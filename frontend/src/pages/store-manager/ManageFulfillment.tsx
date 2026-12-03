import { useEffect, useState } from "react";
import api from "../../api/axios";
import { Printer, PackageCheck, Box } from "lucide-react";
import QRCode from "react-qr-code";

export default function ManageFulfillment() {
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const loadOrders = () => {
    setLoading(true);
    // Fetch all and filter for paid & processing to keep them on screen
    api.get("/store/manage/orders/?status=all")
      .then((res) => {
        const filtered = res.data.filter((o: any) => 
          o.status === "paid" || o.status === "processing"
        );
        setOrders(filtered);
      })
      .catch((err) => console.error(err))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadOrders();
  }, []);

  const markAsPacked = async (id: string) => {
    try {
      await api.post(`/store/manage/orders/${id}/pack/`);
      loadOrders(); // Refresh to show "Packed & Ready" badge
    } catch (e: any) {
      alert(e.response?.data?.error || "Failed to pack order");
    }
  };

  const printSlip = (order: any) => {
    const printWindow = window.open('', '', 'width=800,height=800');
    if (!printWindow) return;
    
    // Grab the pre-rendered SVG QR code from the hidden div
    const qrSvg = document.getElementById(`qr-${order.id}`)?.innerHTML;

    printWindow.document.write(`
      <html>
        <head>
          <title>Packing Slip - ${order.id.slice(0, 8)}</title>
          <style>
            body { font-family: system-ui, -apple-system, sans-serif; padding: 40px; color: #333; }
            .header { border-bottom: 2px solid #333; padding-bottom: 20px; margin-bottom: 20px; }
            table { width: 100%; border-collapse: collapse; margin-top: 20px; }
            th, td { border-bottom: 1px solid #ddd; padding: 12px 8px; text-align: left; }
            th { background: #f9f9f9; font-size: 14px; }
            .qr-container { text-align: center; margin-top: 50px; page-break-inside: avoid; }
            .qr-box { width: 250px; height: 250px; margin: 0 auto; }
          </style>
        </head>
        <body>
          <div class="header">
            <h1 style="margin: 0;">PACKING SLIP</h1>
          </div>
          <p><b>Order ID:</b> ${order.id}</p>
          <p><b>Customer:</b> ${order.full_name}</p>
          <p><b>Phone:</b> ${order.phone}</p>
          <p><b>Address:</b> ${order.shipping_address}</p>
          
          <table>
            <thead>
              <tr><th>Item Details</th><th>Qty</th></tr>
            </thead>
            <tbody>
              ${order.items.map((i: any) => `
                <tr>
                  <td>${i.product_name} ${i.color ? `(${i.color})` : ''}</td>
                  <td>${i.quantity}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
          
          <div class="qr-container">
            <div class="qr-box">${qrSvg}</div>
            <p style="font-size: 14px; margin-top: 15px; color: #555;">Scan with Shipper App to Dispatch</p>
          </div>
        </body>
      </html>
    `);
    printWindow.document.close();
    
    // Slight delay to ensure SVG renders before print dialog opens
    setTimeout(() => {
      printWindow.print();
    }, 500);
  };

  if (loading) return <div className="p-6 text-gray-500 animate-pulse">Loading fulfillment queue...</div>;

  return (
    <div className="p-4 sm:p-6 max-w-5xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
          <Box className="text-blue-600" /> Store Fulfillment
        </h1>
        <p className="text-sm text-gray-500 mt-1">Print slips, pack orders, and hand off to shippers.</p>
      </div>
      
      {orders.length === 0 ? (
        <div className="text-center py-12 bg-white dark:bg-gray-900 rounded-xl border border-dashed border-gray-300 dark:border-gray-700">
          <PackageCheck className="w-12 h-12 text-gray-300 mx-auto mb-3" />
          <p className="text-gray-500 font-medium">All caught up! No orders waiting to be packed.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {orders.map((order) => (
            <div key={order.id} className="border border-gray-200 dark:border-gray-800 p-4 rounded-xl flex flex-col sm:flex-row justify-between items-start sm:items-center bg-white dark:bg-gray-900 shadow-sm gap-4 transition-all hover:shadow-md">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <h3 className="font-bold text-lg text-gray-900 dark:text-white">#{order.id.slice(0, 8)}</h3>
                  {order.status === "processing" && (
                    <span className="bg-emerald-100 text-emerald-700 text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wide">Ready</span>
                  )}
                </div>
                <p className="text-sm font-medium text-gray-700 dark:text-gray-300">{order.full_name}</p>
                <p className="text-xs text-gray-500">{order.items.length} items · {order.total_amount} ETB</p>
              </div>
              
              {/* HIDDEN QR CODE FOR PRINTING */}
              <div id={`qr-${order.id}`} style={{ display: 'none' }}>
                <QRCode value={order.id} size={256} level="H" />
              </div>

              <div className="flex gap-2 w-full sm:w-auto mt-2 sm:mt-0">
                <button 
                  onClick={() => printSlip(order)}
                  className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2.5 bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 rounded-lg text-sm font-medium transition-colors"
                >
                  <Printer size={16} /> Print Slip
                </button>
                
                {order.status === "paid" ? (
                  <button 
                    onClick={() => markAsPacked(order.id)}
                    className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-medium transition-colors shadow-sm"
                  >
                    <PackageCheck size={16} /> Mark Packed
                  </button>
                ) : (
                  <div className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-lg text-sm font-bold">
                    <PackageCheck size={16} /> Packed
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}