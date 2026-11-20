import { useEffect, useState } from "react";
import { Clock } from "lucide-react";
import api from "../../api/axios";

type OrderItem = {
  id: string;
  product_name?: string;
  name?: string;
  quantity: number;
  price?: string;
};

type Order = {
  id: string;
  status: string;
  full_name: string;
  phone: string;
  shipping_address: string;
  total_amount: string;
  created_at: string;
  items?: OrderItem[];
};

const ReviewShipping = () => {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [hours, setHours] = useState(24);

  const fetchOrders = async () => {
    try {
      setLoading(true);

      const response = await api.get("/store/manage/shipping/review/", {
        params: {
          hours,
          statuses: "paid,refund_requested",
        },
      });

      const data = Array.isArray(response.data)
        ? response.data
        : response.data.results || [];

      setOrders(
        data.filter(
          (order: Order) =>
            order.status === "paid" ||
            order.status === "refund_requested"
        )
      );
    } catch (error) {
      console.error("Failed to fetch shipping reviews:", error);
      setOrders([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrders();
  }, [hours]);

  const formatDate = (date: string) => {
    return new Date(date).toLocaleString();
  };

  return (
    <div className="p-4 text-gray-900 dark:text-gray-100">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-gray-900 dark:text-white">
            Review Shipping
          </h1>

          <p className="text-sm text-gray-500 dark:text-gray-400">
            Paid and refund-requested orders
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 text-gray-500 dark:text-gray-400" />

          <select
            value={hours}
            onChange={(e) => setHours(Number(e.target.value))}
            className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 outline-none
                       dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200"
          >
            <option value={24}>Last 24 hours</option>
            <option value={48}>Last 48 hours</option>
            <option value={72}>Last 72 hours</option>
            <option value={168}>Last 7 days</option>
          </select>
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900">
        <table className="w-full min-w-[1000px] text-left text-sm">
          <thead className="border-b border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800">
            <tr>
              <th className="px-4 py-3 font-semibold text-gray-700 dark:text-gray-200">
                Order
              </th>

              <th className="px-4 py-3 font-semibold text-gray-700 dark:text-gray-200">
                Customer
              </th>

              <th className="px-4 py-3 font-semibold text-gray-700 dark:text-gray-200">
                Phone
              </th>

              <th className="px-4 py-3 font-semibold text-gray-700 dark:text-gray-200">
                Location
              </th>

              <th className="px-4 py-3 font-semibold text-gray-700 dark:text-gray-200">
                Products
              </th>

              <th className="px-4 py-3 font-semibold text-gray-700 dark:text-gray-200">
                Total
              </th>

              <th className="px-4 py-3 font-semibold text-gray-700 dark:text-gray-200">
                Status
              </th>

              <th className="px-4 py-3 font-semibold text-gray-700 dark:text-gray-200">
                Date
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
            {loading ? (
              <tr>
                <td
                  colSpan={8}
                  className="px-4 py-8 text-center text-gray-500 dark:text-gray-400"
                >
                  Loading orders...
                </td>
              </tr>
            ) : orders.length === 0 ? (
              <tr>
                <td
                  colSpan={8}
                  className="px-4 py-8 text-center text-gray-500 dark:text-gray-400"
                >
                  No orders found.
                </td>
              </tr>
            ) : (
              orders.map((order) => (
                <tr
                  key={order.id}
                  className="hover:bg-gray-50 dark:hover:bg-gray-800/70"
                >
                  <td className="whitespace-nowrap px-4 py-3 font-medium text-gray-900 dark:text-white">
                    #{order.id}
                  </td>

                  <td className="whitespace-nowrap px-4 py-3 text-gray-800 dark:text-gray-200">
                    {order.full_name}
                  </td>

                  <td className="whitespace-nowrap px-4 py-3 text-gray-600 dark:text-gray-400">
                    {order.phone}
                  </td>

                  <td className="max-w-[220px] px-4 py-3 text-gray-600 dark:text-gray-400">
                    <div
                      className="truncate"
                      title={order.shipping_address}
                    >
                      {order.shipping_address || "-"}
                    </div>
                  </td>

                  <td className="px-4 py-3">
                    {order.items && order.items.length > 0 ? (
                      <div className="space-y-1">
                        {order.items.map((item) => (
                          <div
                            key={item.id}
                            className="text-gray-700 dark:text-gray-300"
                          >
                            <span className="font-medium">
                              {item.product_name || item.name || "Product"}
                            </span>

                            <span className="ml-1 text-gray-500 dark:text-gray-400">
                              × {item.quantity}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <span className="text-gray-400 dark:text-gray-500">
                        No products
                      </span>
                    )}
                  </td>

                  <td className="whitespace-nowrap px-4 py-3 font-medium text-gray-900 dark:text-white">
                    {order.total_amount}
                  </td>

                  <td className="whitespace-nowrap px-4 py-3">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
                        order.status === "paid"
                          ? "bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300"
                          : "bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300"
                      }`}
                    >
                      {order.status === "refund_requested"
                        ? "Refund Requested"
                        : "Paid"}
                    </span>
                  </td>

                  <td className="whitespace-nowrap px-4 py-3 text-gray-500 dark:text-gray-400">
                    {formatDate(order.created_at)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default ReviewShipping;