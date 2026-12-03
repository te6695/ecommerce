import { useEffect, useState } from "react";
import api from "../../api/axios";
import {
  Printer,
  PackageCheck,
  Box,
  QrCode,
  ShieldCheck,
  UserRound,
  Phone,
  MapPin,
  Package,
  CheckCircle2,
} from "lucide-react";
import QRCode from "react-qr-code";

export default function ManageFulfillment() {
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const loadOrders = () => {
    setLoading(true);

    api
      .get("/store/manage/orders/?status=all")
      .then((res) => {
        const filtered = res.data.filter(
          (o: any) =>
            o.status === "paid" ||
            o.status === "processing"
        );

        setOrders(filtered);
      })
      .catch((err) => {
        console.error(err);
      })
      .finally(() => {
        setLoading(false);
      });
  };

  useEffect(() => {
    loadOrders();
  }, []);

  const markAsPacked = async (id: string) => {
    try {
      await api.post(
        `/store/manage/orders/${id}/pack/`
      );

      loadOrders();
    } catch (e: any) {
      alert(
        e.response?.data?.error ||
          "Failed to pack order"
      );
    }
  };

  const printSlip = (order: any) => {
    const printWindow = window.open(
      "",
      "",
      "width=900,height=900"
    );

    if (!printWindow) {
      return;
    }

    const qrSvg =
      document.getElementById(
        `qr-${order.id}`
      )?.innerHTML || "";

    const itemsHtml = order.items
      .map(
        (item: any) => `
          <tr>
            <td>
              <div style="font-weight:600;">
                ${item.product_name}
              </div>

              ${
                item.color
                  ? `<div style="font-size:12px;color:#666;">
                      Color: ${item.color}
                    </div>`
                  : ""
              }
            </td>

            <td style="text-align:center;">
              ${item.quantity}
            </td>
          </tr>
        `
      )
      .join("");

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>
            Packing Slip - ${String(
              order.id
            ).slice(0, 8)}
          </title>

          <meta
            name="viewport"
            content="width=device-width, initial-scale=1"
          />

          <style>
            * {
              box-sizing: border-box;
            }

            body {
              margin: 0;
              padding: 32px;
              font-family:
                Arial,
                Helvetica,
                sans-serif;
              color: #111827;
              background: white;
            }

            .page {
              width: 100%;
              max-width: 760px;
              margin: 0 auto;
            }

            .header {
              display: flex;
              justify-content: space-between;
              align-items: flex-start;
              gap: 20px;
              border-bottom: 2px solid #111827;
              padding-bottom: 18px;
              margin-bottom: 22px;
            }

            .title {
              font-size: 28px;
              font-weight: 800;
              letter-spacing: -0.5px;
              margin: 0;
            }

            .subtitle {
              margin-top: 6px;
              color: #6b7280;
              font-size: 13px;
            }

            .order-box {
              border: 1px solid #d1d5db;
              border-radius: 10px;
              padding: 10px 14px;
              text-align: right;
              min-width: 170px;
            }

            .order-label {
              color: #6b7280;
              font-size: 10px;
              text-transform: uppercase;
              letter-spacing: 1px;
              font-weight: 700;
            }

            .order-number {
              font-size: 18px;
              font-weight: 800;
              margin-top: 4px;
            }

            .customer-grid {
              display: grid;
              grid-template-columns:
                1fr 1fr;
              gap: 12px;
              margin-bottom: 24px;
            }

            .info-card {
              border: 1px solid #e5e7eb;
              border-radius: 10px;
              padding: 14px;
            }

            .info-label {
              color: #6b7280;
              font-size: 10px;
              text-transform: uppercase;
              letter-spacing: .8px;
              font-weight: 700;
              margin-bottom: 5px;
            }

            .info-value {
              font-size: 13px;
              font-weight: 600;
              line-height: 1.45;
            }

            table {
              width: 100%;
              border-collapse: collapse;
              margin-top: 10px;
            }

            th {
              background: #f3f4f6;
              color: #374151;
              font-size: 11px;
              text-transform: uppercase;
              letter-spacing: .5px;
              padding: 11px 10px;
              text-align: left;
            }

            td {
              border-bottom: 1px solid #e5e7eb;
              padding: 12px 10px;
              font-size: 13px;
            }

            .verification {
              margin-top: 32px;
              border: 2px solid #111827;
              border-radius: 14px;
              padding: 24px;
              text-align: center;
              page-break-inside: avoid;
            }

            .verification-title {
              font-size: 17px;
              font-weight: 800;
              margin-bottom: 5px;
            }

            .verification-subtitle {
              color: #6b7280;
              font-size: 12px;
              line-height: 1.5;
              max-width: 500px;
              margin: 0 auto 18px;
            }

            .qr {
              width: 250px;
              height: 250px;
              margin: 0 auto;
            }

            .scan-code {
              margin-top: 12px;
              font-family: monospace;
              font-size: 12px;
              color: #374151;
              word-break: break-all;
            }

            .steps {
              margin-top: 18px;
              display: grid;
              grid-template-columns:
                1fr 1fr 1fr;
              gap: 10px;
              text-align: left;
            }

            .step {
              border: 1px solid #e5e7eb;
              border-radius: 8px;
              padding: 10px;
              font-size: 11px;
              line-height: 1.4;
            }

            .step-number {
              font-weight: 800;
              margin-bottom: 3px;
            }

            .footer {
              margin-top: 28px;
              border-top: 1px solid #e5e7eb;
              padding-top: 12px;
              color: #6b7280;
              font-size: 10px;
              text-align: center;
            }

            @media print {
              body {
                padding: 0;
              }

              .page {
                max-width: none;
              }
            }

            @media (max-width: 600px) {
              .customer-grid {
                grid-template-columns: 1fr;
              }

              .steps {
                grid-template-columns: 1fr;
              }

              .header {
                flex-direction: column;
              }

              .order-box {
                text-align: left;
              }
            }
          </style>
        </head>

        <body>
          <div class="page">

            <div class="header">
              <div>
                <h1 class="title">
                  PACKING SLIP
                </h1>

                <div class="subtitle">
                  Customer delivery verification document
                </div>
              </div>

              <div class="order-box">
                <div class="order-label">
                  Order
                </div>

                <div class="order-number">
                  #${String(
                    order.id
                  ).slice(0, 8)}
                </div>
              </div>
            </div>

            <div class="customer-grid">

              <div class="info-card">
                <div class="info-label">
                  Customer
                </div>

                <div class="info-value">
                  ${order.full_name}
                </div>
              </div>

              <div class="info-card">
                <div class="info-label">
                  Phone
                </div>

                <div class="info-value">
                  ${order.phone}
                </div>
              </div>

              <div class="info-card">
                <div class="info-label">
                  Delivery Address
                </div>

                <div class="info-value">
                  ${order.shipping_address}
                </div>
              </div>

              <div class="info-card">
                <div class="info-label">
                  Order Total
                </div>

                <div class="info-value">
                  ${order.total_amount} ETB
                </div>
              </div>

            </div>

            <div>
              <div
                style="
                  font-size:12px;
                  font-weight:800;
                  text-transform:uppercase;
                  letter-spacing:.8px;
                  margin-bottom:8px;
                "
              >
                Order Items
              </div>

              <table>
                <thead>
                  <tr>
                    <th>
                      Product
                    </th>

                    <th
                      style="
                        text-align:center;
                        width:100px;
                      "
                    >
                      Quantity
                    </th>
                  </tr>
                </thead>

                <tbody>
                  ${itemsHtml}
                </tbody>
              </table>
            </div>

            <div class="verification">

              <div class="verification-title">
                CUSTOMER DELIVERY VERIFICATION
              </div>

              <div class="verification-subtitle">
                The customer must scan this QR code
                from their account before confirming
                that this order was received.
              </div>

              <div class="qr">
                ${qrSvg}
              </div>

              <div class="scan-code">
                Order verification code:
                ${order.id}
              </div>

              <div class="steps">

                <div class="step">
                  <div class="step-number">
                    1. Open Orders
                  </div>

                  Customer opens this order
                  in the ecommerce app.
                </div>

                <div class="step">
                  <div class="step-number">
                    2. Scan QR
                  </div>

                  Customer opens the scanner
                  and scans this printed code.
                </div>

                <div class="step">
                  <div class="step-number">
                    3. Confirm
                  </div>

                  Only after the order is
                  verified can delivery
                  condition and received time
                  be confirmed.
                </div>

              </div>

            </div>

            <div class="footer">
              Keep this slip with the package
              until delivery is completed.
            </div>

          </div>
        </body>
      </html>
    `);

    printWindow.document.close();

    setTimeout(() => {
      printWindow.focus();
      printWindow.print();
    }, 500);
  };

  if (loading) {
    return (
      <div className="min-h-[300px] flex items-center justify-center p-6">
        <div className="flex items-center gap-3 text-sm text-gray-500">
          <div className="w-5 h-5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
          Loading fulfillment queue...
        </div>
      </div>
    );
  }

  return (
    <div className="w-full min-h-full bg-gray-50 dark:bg-gray-950 px-3 py-4 sm:px-5 sm:py-6 lg:px-8">
      <div className="max-w-6xl mx-auto">

        {/* HEADER */}
        <div className="mb-6">

          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">

            <div className="flex items-start gap-3">

              <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-blue-100 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                <Box className="w-6 h-6" />
              </div>

              <div>
                <h1 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white">
                  Store Fulfillment
                </h1>

                <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400 mt-1">
                  Print verification slips, pack orders,
                  and prepare them for delivery.
                </p>
              </div>

            </div>

            <div className="inline-flex items-center gap-2 self-start sm:self-auto px-3 py-2 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-sm">
              <Package className="w-4 h-4 text-blue-600" />

              <span className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                {orders.length}{" "}
                {orders.length === 1
                  ? "order"
                  : "orders"}{" "}
                waiting
              </span>
            </div>

          </div>
        </div>

        {/* EMPTY */}
        {orders.length === 0 ? (
          <div className="bg-white dark:bg-gray-900 rounded-2xl border border-dashed border-gray-300 dark:border-gray-700 px-5 py-14 text-center">

            <div className="w-16 h-16 mx-auto rounded-full bg-emerald-50 dark:bg-emerald-950/30 flex items-center justify-center mb-4">
              <PackageCheck className="w-8 h-8 text-emerald-500" />
            </div>

            <h2 className="text-base font-bold text-gray-900 dark:text-white">
              All caught up
            </h2>

            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
              No paid or processing orders are
              currently waiting to be packed.
            </p>

          </div>
        ) : (
          <div className="space-y-4">

            {orders.map((order) => (
              <div
                key={order.id}
                className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl shadow-sm hover:shadow-md transition-shadow overflow-hidden"
              >

                {/* ORDER TOP */}
                <div className="p-4 sm:p-5">

                  <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">

                    <div className="min-w-0">

                      <div className="flex flex-wrap items-center gap-2 mb-2">

                        <h3 className="font-bold text-base sm:text-lg text-gray-900 dark:text-white">
                          #
                          {String(
                            order.id
                          ).slice(0, 8)}
                        </h3>

                        {order.status ===
                          "paid" && (
                          <span className="inline-flex items-center gap-1 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-900 text-[10px] font-bold px-2 py-1 rounded-full uppercase tracking-wide">
                            <ClockIcon />
                            Awaiting packing
                          </span>
                        )}

                        {order.status ===
                          "processing" && (
                          <span className="inline-flex items-center gap-1 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900 text-[10px] font-bold px-2 py-1 rounded-full uppercase tracking-wide">
                            <CheckCircle2 className="w-3 h-3" />
                            Packed & Ready
                          </span>
                        )}

                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-5 gap-y-1">

                        <div className="flex items-center gap-1.5 text-sm text-gray-700 dark:text-gray-300">
                          <UserRound className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                          <span className="truncate">
                            {order.full_name}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400">
                          <Phone className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">
                            {order.phone}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400">
                          <Package className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {order.items.length}{" "}
                            {order.items.length ===
                            1
                              ? "item"
                              : "items"}{" "}
                            ·{" "}
                            {order.total_amount}{" "}
                            ETB
                          </span>
                        </div>

                      </div>

                    </div>

                    {/* ACTIONS */}
                    <div className="flex flex-col sm:flex-row gap-2 w-full lg:w-auto">

                      <button
                        type="button"
                        onClick={() =>
                          printSlip(order)
                        }
                        className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700 text-gray-800 dark:text-gray-200 rounded-xl text-sm font-semibold transition-colors border border-gray-200 dark:border-gray-700"
                      >
                        <Printer className="w-4 h-4" />
                        Print Slip
                      </button>

                      {order.status ===
                      "paid" ? (
                        <button
                          type="button"
                          onClick={() =>
                            markAsPacked(
                              order.id
                            )
                          }
                          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold transition-colors shadow-sm"
                        >
                          <PackageCheck className="w-4 h-4" />
                          Mark Packed
                        </button>
                      ) : (
                        <div className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900 rounded-xl text-sm font-bold">
                          <CheckCircle2 className="w-4 h-4" />
                          Packed
                        </div>
                      )}

                    </div>

                  </div>

                </div>

                {/* VERIFICATION INFORMATION */}
                <div className="border-t border-gray-100 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-950/30 px-4 sm:px-5 py-3">

                  <div className="flex flex-col sm:flex-row sm:items-center gap-3">

                    <div className="w-9 h-9 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 flex items-center justify-center shrink-0">
                      <QrCode className="w-5 h-5 text-blue-600" />
                    </div>

                    <div className="min-w-0">
                      <p className="text-xs font-bold text-gray-800 dark:text-gray-200">
                        Customer delivery verification
                      </p>

                      <p className="text-[11px] text-gray-500 dark:text-gray-400 leading-relaxed">
                        The printed QR code identifies this
                        order. The customer scans it from
                        their account before confirming
                        receipt, condition, and received time.
                      </p>
                    </div>

                    <div className="sm:ml-auto flex items-center gap-1.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                      <ShieldCheck className="w-4 h-4" />
                      Order-specific verification
                    </div>

                  </div>

                </div>

                {/* HIDDEN QR FOR PRINTING */}
                <div
                  id={`qr-${order.id}`}
                  className="hidden"
                >
                  <QRCode
                    value={order.id}
                    size={256}
                    level="H"
                  />
                </div>

              </div>
            ))}

          </div>
        )}

      </div>
    </div>
  );
}

function ClockIcon() {
  return (
    <span className="inline-block w-2.5 h-2.5 rounded-full bg-blue-500" />
  );
}