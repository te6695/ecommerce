import { useEffect, useState } from "react";
import api from "../../api/axios";
import {
  Printer,
  PackageCheck,
  Box,
  QrCode,
} from "lucide-react";
import QRCode from "react-qr-code";

export default function ManageFulfillment() {
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const loadOrders = async () => {
    setLoading(true);

    try {
      const { data } = await api.get(
        "/store/manage/orders/?status=all"
      );

      const filtered = data.filter(
        (o: any) =>
          o.status === "paid" ||
          o.status === "processing"
      );

      setOrders(filtered);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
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
      "width=800,height=900"
    );

    if (!printWindow) {
      return;
    }

    const qrSvg = document.getElementById(
      `qr-${order.id}`
    )?.innerHTML;

    printWindow.document.write(`
      <html>
        <head>
          <title>
            Packing Slip - ${order.id.slice(0, 8)}
          </title>

          <style>
            body {
              font-family:
                Arial,
                Helvetica,
                sans-serif;
              padding: 32px;
              color: #222;
            }

            .header {
              border-bottom: 2px solid #222;
              padding-bottom: 16px;
              margin-bottom: 20px;
            }

            .title {
              font-size: 24px;
              font-weight: 700;
              margin: 0;
            }

            .subtitle {
              color: #666;
              margin-top: 6px;
            }

            .info {
              margin: 18px 0;
            }

            .info p {
              margin: 7px 0;
            }

            table {
              width: 100%;
              border-collapse: collapse;
              margin-top: 20px;
            }

            th,
            td {
              border-bottom: 1px solid #ddd;
              padding: 10px 8px;
              text-align: left;
            }

            th {
              background: #f5f5f5;
            }

            .verification {
              margin-top: 36px;
              padding-top: 24px;
              border-top: 2px dashed #bbb;
              text-align: center;
            }

            .qr {
              width: 240px;
              height: 240px;
              margin: 18px auto;
            }

            .instruction {
              font-size: 13px;
              color: #555;
              max-width: 420px;
              margin: 0 auto;
              line-height: 1.5;
            }

            .order-code {
              font-family: monospace;
              font-size: 16px;
              font-weight: 700;
              margin-top: 10px;
            }

            @media print {
              body {
                padding: 20px;
              }
            }
          </style>
        </head>

        <body>
          <div class="header">
            <h1 class="title">
              PACKING SLIP
            </h1>

            <div class="subtitle">
              Customer Delivery Verification
            </div>
          </div>

          <div class="info">
            <p>
              <b>Order ID:</b>
              ${order.id}
            </p>

            <p>
              <b>Customer:</b>
              ${order.full_name}
            </p>

            <p>
              <b>Phone:</b>
              ${order.phone}
            </p>

            <p>
              <b>Address:</b>
              ${order.shipping_address}
            </p>
          </div>

          <table>
            <thead>
              <tr>
                <th>Product</th>
                <th>Quantity</th>
              </tr>
            </thead>

            <tbody>
              ${order.items
                .map(
                  (item: any) => `
                    <tr>
                      <td>
                        ${item.product_name}
                        ${
                          item.color
                            ? ` (${item.color})`
                            : ""
                        }
                      </td>

                      <td>
                        ${item.quantity}
                      </td>
                    </tr>
                  `
                )
                .join("")}
            </tbody>
          </table>

          <div class="verification">
            <div>
              <b>
                CUSTOMER DELIVERY VERIFICATION
              </b>
            </div>

            <div class="qr">
              ${qrSvg || ""}
            </div>

            <div class="order-code">
              ${order.id}
            </div>

            <p class="instruction">
              When the customer receives this
              package, they should open the
              order in their account and scan
              this QR code to verify that the
              package belongs to their order.
            </p>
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
      <div className="p-6 text-gray-500">
        Loading fulfillment queue...
      </div>
    );
  }

  return (
    <div className="w-full max-w-5xl mx-auto p-4 sm:p-6">
      <div className="mb-6">
        <div className="flex items-center gap-2">
          <Box className="w-6 h-6 text-blue-600" />

          <h1 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white">
            Store Fulfillment
          </h1>
        </div>

        <p className="text-sm text-gray-500 mt-1">
          Print the package slip, pack the order,
          and hand it to the shipper.
        </p>
      </div>

      {orders.length === 0 ? (
        <div className="text-center py-12 bg-white dark:bg-gray-900 rounded-xl border border-dashed border-gray-300 dark:border-gray-700">
          <PackageCheck className="w-12 h-12 text-gray-300 mx-auto mb-3" />

          <p className="text-gray-500 font-medium">
            All caught up! No orders waiting
            to be packed.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {orders.map((order) => (
            <div
              key={order.id}
              className="border border-gray-200 dark:border-gray-800 p-4 rounded-xl bg-white dark:bg-gray-900 shadow-sm"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <h3 className="font-bold text-lg text-gray-900 dark:text-white">
                      #{order.id.slice(0, 8)}
                    </h3>

                    {order.status ===
                      "processing" && (
                      <span className="bg-emerald-100 text-emerald-700 text-[10px] font-bold px-2 py-0.5 rounded-full uppercase">
                        Ready
                      </span>
                    )}
                  </div>

                  <p className="text-sm font-medium text-gray-700 dark:text-gray-300">
                    {order.full_name}
                  </p>

                  <p className="text-xs text-gray-500">
                    {order.items.length} items ·{" "}
                    {order.total_amount} ETB
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
                  <button
                    onClick={() =>
                      printSlip(order)
                    }
                    className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2.5 bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 rounded-lg text-sm font-medium"
                  >
                    <Printer size={16} />
                    Print Slip
                  </button>

                  {order.status === "paid" ? (
                    <button
                      onClick={() =>
                        markAsPacked(order.id)
                      }
                      className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-medium"
                    >
                      <PackageCheck size={16} />
                      Mark Packed
                    </button>
                  ) : (
                    <div className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-lg text-sm font-bold">
                      <PackageCheck size={16} />
                      Packed
                    </div>
                  )}
                </div>
              </div>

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

              <div className="mt-3 flex items-center gap-2 text-[11px] text-gray-500">
                <QrCode className="w-3.5 h-3.5" />

                <span>
                  Printed QR identifies this order
                  for customer delivery verification.
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}