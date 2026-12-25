from datetime import date, datetime, timedelta, timezone

import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor


class DemandForecaster:
    """
    Forecast daily product demand using historical order quantities.

    Uses a moving-average fallback when insufficient history exists.
    Uses Random Forest when sufficient daily observations are available.
    Uses Ethiopia's local date (UTC+3) for date alignment.
    """

    def __init__(self):
        self.minimum_training_days = 21
        self.random_state = 42

    @staticmethod
    def get_local_date():
        """
        Ethiopia uses UTC+3 throughout the year.
        This avoids depending on the AI server's local timezone.
        """
        ethiopia_timezone = timezone(timedelta(hours=3))
        return datetime.now(ethiopia_timezone).date()

    @staticmethod
    def prepare_history(sales_history, as_of_date=None):
        if not sales_history:
            return pd.Series(dtype=float)

        df = pd.DataFrame(sales_history)

        required = {"date", "quantity_sold"}

        if not required.issubset(df.columns):
            raise ValueError(
                "Sales history must contain date and quantity_sold."
            )

        df["date"] = pd.to_datetime(
            df["date"], errors="coerce"
        )

        df["quantity_sold"] = pd.to_numeric(
            df["quantity_sold"], errors="coerce"
        )

        df = df.dropna(
            subset=["date", "quantity_sold"]
        )

        if df.empty:
            return pd.Series(dtype=float)

        daily = (
            df.groupby(df["date"].dt.normalize())["quantity_sold"]
            .sum()
            .sort_index()
        )

        if as_of_date is None:
            as_of_date = DemandForecaster.get_local_date()

        as_of_timestamp = pd.Timestamp(as_of_date)

        # Include the latest recorded date or the current local date,
        # whichever is later.
        history_end = max(
            daily.index.max(),
            as_of_timestamp
        )

        full_dates = pd.date_range(
            start=daily.index.min(),
            end=history_end,
            freq="D"
        )

        daily = daily.reindex(
            full_dates,
            fill_value=0
        )

        return daily.astype(float)

    @staticmethod
    def create_features(series):
        frame = pd.DataFrame({
            "demand": series
        })

        frame["lag_1"] = frame["demand"].shift(1)
        frame["lag_2"] = frame["demand"].shift(2)
        frame["lag_7"] = frame["demand"].shift(7)

        frame["rolling_7"] = (
            frame["demand"]
            .shift(1)
            .rolling(window=7)
            .mean()
        )

        frame["rolling_14"] = (
            frame["demand"]
            .shift(1)
            .rolling(window=14)
            .mean()
        )

        frame["day_of_week"] = frame.index.dayofweek
        frame["day_of_month"] = frame.index.day
        frame["month"] = frame.index.month

        return frame.dropna()

    @staticmethod
    def moving_average_forecast(series, horizon):
        if series.empty:
            return [0.0] * horizon

        recent = series.tail(min(7, len(series)))

        average = max(
            0.0,
            float(recent.mean())
        )

        return [round(average, 2)] * horizon

    def forecast(self, sales_history, horizon=7, as_of_date=None):
        if not 1 <= horizon <= 30:
            raise ValueError(
                "Forecast horizon must be between 1 and 30 days."
            )

        if as_of_date is None:
            as_of_date = self.get_local_date()

        series = self.prepare_history(
            sales_history,
            as_of_date=as_of_date
        )

        if series.empty:
            return {
                "method": "insufficient_data",
                "historical_days": 0,
                "forecast": [],
                "message": "No historical sales data is available."
            }

        # Forecast dates always begin after the latest date
        # included in the prepared historical series.
        forecast_start_date = (
            series.index[-1] + timedelta(days=1)
        )

        if float(series.sum()) == 0:
            results = []

            for i in range(horizon):
                forecast_date = (
                    forecast_start_date + timedelta(days=i)
                )

                results.append({
                    "date": forecast_date.date().isoformat(),
                    "predicted_demand": 0.0
                })

            return {
                "method": "no_sales_history",
                "historical_days": len(series),
                "total_historical_units": 0,
                "average_daily_demand": 0.0,
                "forecast_start_date": forecast_start_date.date().isoformat(),
                "forecast_end_date": results[-1]["date"],
                "forecast": results,
                "total_predicted_demand": 0.0,
                "message": "No sales were recorded in the available history."
            }

        # Use moving average when historical data is insufficient.
        if len(series) < self.minimum_training_days:

            predictions = self.moving_average_forecast(
                series,
                horizon
            )

            method = "moving_average"

        else:
            features = self.create_features(series)

            if len(features) < 7:

                predictions = self.moving_average_forecast(
                    series,
                    horizon
                )

                method = "moving_average"

            else:
                X = features.drop(columns=["demand"])
                y = features["demand"]

                model = RandomForestRegressor(
                    n_estimators=150,
                    max_depth=8,
                    min_samples_leaf=2,
                    random_state=self.random_state,
                    n_jobs=-1
                )

                model.fit(X, y)

                working = series.copy()
                predictions = []

                for _ in range(horizon):

                    next_date = (
                        working.index[-1] + timedelta(days=1)
                    )

                    row = {
                        "lag_1": working.iloc[-1],
                        "lag_2": working.iloc[-2],
                        "lag_7": (
                            working.iloc[-7]
                            if len(working) >= 7
                            else working.mean()
                        ),
                        "rolling_7": working.tail(7).mean(),
                        "rolling_14": working.tail(14).mean(),
                        "day_of_week": next_date.dayofweek,
                        "day_of_month": next_date.day,
                        "month": next_date.month
                    }

                    prediction = float(
                        model.predict(
                            pd.DataFrame([row])
                        )[0]
                    )

                    prediction = max(0.0, prediction)

                    predictions.append(
                        round(prediction, 2)
                    )

                    working.loc[next_date] = prediction

                method = "random_forest"

        results = []

        for i, prediction in enumerate(
            predictions,
            start=1
        ):
            forecast_date = (
                series.index[-1] + timedelta(days=i)
            )

            results.append({
                "date": forecast_date.date().isoformat(),
                "predicted_demand": prediction
            })

        return {
            "method": method,
            "historical_days": len(series),
            "total_historical_units": int(series.sum()),
            "average_daily_demand": round(
                float(series.mean()), 2
            ),
            "forecast_start_date": results[0]["date"],
            "forecast_end_date": results[-1]["date"],
            "forecast": results,
            "total_predicted_demand": round(
                float(sum(predictions)), 2
            ),
            "message": "Demand forecast generated successfully."
        }

    def evaluate(self, sales_history, horizon=7):
        """
        Evaluate demand forecasting using rolling historical backtesting.

        Train on historical observations, forecast the next horizon days,
        and compare predictions with actual recorded demand.
        """

        if not 1 <= horizon <= 30:
            raise ValueError(
                "Evaluation horizon must be between 1 and 30 days."
            )

        if not sales_history:
            return {
                "success": False,
                "message": "No historical sales data available."
            }

        # Use the latest actual sales date, not today's date.
        raw_dates = pd.to_datetime(
            [row["date"] for row in sales_history],
            errors="coerce"
        )

        valid_dates = raw_dates.dropna()

        if valid_dates.empty:
            return {
                "success": False,
                "message": "No valid historical dates available."
            }

        last_date = valid_dates.max().date()

        series = self.prepare_history(
            sales_history,
            as_of_date=last_date
        )

        # At least 21 training days plus one complete test horizon.
        minimum_training_days = self.minimum_training_days

        if len(series) < minimum_training_days + horizon:
            return {
                "success": False,
                "message": (
                    f"Insufficient history. At least "
                    f"{minimum_training_days + horizon} daily observations "
                    f"are required for a {horizon}-day evaluation."
                ),
                "historical_days": len(series),
                "required_days": minimum_training_days + horizon
            }

        actual_values = []
        predicted_values = []

        method_counts = {
            "random_forest": 0,
            "moving_average": 0
        }

        windows = []

        # Rolling-origin evaluation.
        # Each test window is forecast using only data available
        # before that window begins.
        for origin in range(
            minimum_training_days,
            len(series) - horizon + 1,
            horizon
        ):

            training_series = series.iloc[:origin]
            test_series = series.iloc[origin:origin + horizon]

            origin_date = training_series.index[-1].date()

            # Convert the training series into historical records.
            training_history = [
                {
                    "date": timestamp.date().isoformat(),
                    "quantity_sold": float(quantity)
                }
                for timestamp, quantity in training_series.items()
            ]

            prediction_result = self.forecast(
                sales_history=training_history,
                horizon=horizon,
                as_of_date=origin_date
            )

            predictions = [
                float(item["predicted_demand"])
                for item in prediction_result["forecast"]
            ]

            actuals = [
                float(value)
                for value in test_series.tolist()
            ]

            if len(predictions) != len(actuals):
                continue

            actual_values.extend(actuals)
            predicted_values.extend(predictions)

            method = prediction_result["method"]

            if method in method_counts:
                method_counts[method] += 1

            windows.append({
                "training_end_date": origin_date.isoformat(),
                "test_start_date": test_series.index[0].date().isoformat(),
                "test_end_date": test_series.index[-1].date().isoformat(),
                "method": method,
                "days_evaluated": len(actuals)
            })

        if not actual_values:
            return {
                "success": False,
                "message": "No valid evaluation windows could be generated."
            }

        actual = np.array(actual_values, dtype=float)
        predicted = np.array(predicted_values, dtype=float)

        errors = predicted - actual
        absolute_errors = np.abs(errors)

        mae = float(np.mean(absolute_errors))

        rmse = float(
            np.sqrt(np.mean(errors ** 2))
        )

        total_actual = float(np.sum(actual))

        wape = (
            float(np.sum(absolute_errors) / total_actual * 100)
            if total_actual > 0
            else None
        )

        # MAPE excludes zero-demand days because division by zero
        # would make the metric undefined.
        nonzero_mask = actual != 0

        mape = (
            float(
                np.mean(
                    np.abs(
                        (actual[nonzero_mask] - predicted[nonzero_mask])
                        / actual[nonzero_mask]
                    )
                ) * 100
            )
            if np.any(nonzero_mask)
            else None
        )

        # Symmetric MAPE handles zero values more safely.
        smape_denominator = np.abs(actual) + np.abs(predicted)

        smape_values = np.divide(
            2 * absolute_errors,
            smape_denominator,
            out=np.zeros_like(absolute_errors),
            where=smape_denominator != 0
        )

        smape = float(np.mean(smape_values) * 100)

        # Positive bias means overforecasting.
        # Negative bias means underforecasting.
        forecast_bias = float(np.mean(errors))

        bias_percentage = (
            float(np.sum(errors) / total_actual * 100)
            if total_actual > 0
            else None
        )

        return {
            "success": True,
            "evaluation_method": "rolling_origin_backtesting",
            "forecast_horizon": horizon,
            "historical_days": len(series),
            "evaluated_days": len(actual),
            "evaluation_windows": len(windows),

            "metrics": {
                "mae": round(mae, 4),
                "rmse": round(rmse, 4),
                "mape": (
                    round(mape, 2)
                    if mape is not None else None
                ),
                "wape": (
                    round(wape, 2)
                    if wape is not None else None
                ),
                "smape": round(smape, 2),
                "forecast_bias": round(forecast_bias, 4),
                "bias_percentage": (
                    round(bias_percentage, 2)
                    if bias_percentage is not None else None
                )
            },

            "method_counts": method_counts,
            "windows": windows,

            "interpretation": {
                "mae": "Average absolute error in units.",
                "rmse": "Penalizes larger forecasting errors.",
                "mape": "Average percentage error on nonzero-demand days.",
                "wape": "Total absolute error relative to total actual demand.",
                "smape": "Symmetric percentage error.",
                "forecast_bias": (
                    "Positive means overforecasting; "
                    "negative means underforecasting."
                )
            }
        }


# Reusable forecasting instance
demand_forecaster = DemandForecaster()


def forecast_product_demand(sales_history, horizon=7):
    return demand_forecaster.forecast(
        sales_history=sales_history,
        horizon=horizon
    )


def evaluate_product_demand(sales_history, horizon=7):
    return demand_forecaster.evaluate(
        sales_history=sales_history,
        horizon=horizon
    )