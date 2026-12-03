import { useEffect, useState } from "react";
import api from "../../api/axios";
import { Printer, PackageCheck } from "lucide-react";
import QRCode from "react-qr-code"; // <-- IMPORT THIS

export default function ManageFulfillment() {
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const loadOrders = () => {
    setLoading(true);
    api.get("/store/manage/orders/?status=paid")
      .then((res) => setOrders(res.data))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadOrders();
  }, []);

  const markAsPacked = async (id: string) => {
    try {
      await api.post(`/store/manage/orders/${id}/pack/`);
      loadOrders();
    } catch (e: any) {
      alert(e.response?.data?.error || "Failed to pack order");
    }
  };

  const printSlip = (order: any) => {
    const printWindow = window.open('', '', 'width=800,height=800');
    if (!printWindow) return;
    
    // We generate the SVG string for the QR code directly
    const qrSvg = document.getElementById(`qr-${order.id}`)?.innerHTML;

    printWindow.document.write(`
      <html>
        <head>
          <title>Packing Slip - ${order.id.slice(0, 8)}</title>
          <style>
            body { font-family: sans-serif; padding: 20px; }
            table { width: 100%; border-collapse: collapse; margin-top: 20px; }
            th, td { border-bottom: 1px solid #ccc; padding: 8px; text-align: left; }
            .qr-container { text-align: center; margin-top: 40px; }
            .qr-box { width: 250px; height: 250px; margin: 0 auto; }
          </style>
        </head>
        <body>
          <h2>PACKING SLIP</h2>
          <p><b>Order:</b> ${order.id}</p>
          <p><b>Customer:</b> ${order.full_name}</p>
          <p><b>Phone:</b> ${order.phone}</p>
          <p><b>Address:</b> ${order.shipping_address}</p>
          
          <table>
            <thead>
              <tr><th>Item</th><th>Qty</th></tr>
            </thead>
            <tbody>
              ${order.items.map((i: any) => `
                <tr><td>${i.product_name} (${i.color || 'N/A'})</td><td>${i.quantity}</td></tr>
              `).join('')}
            </tbody>
          </table>
          
          <div class="qr-container">
            <div class="qr-box">${qrSvg}</div>
            <p style="font-size: 12px; margin-top: 10px;">Scan this QR code with the Shipper app</p>
          </div>
        </body>
      </html>
    `);
    printWindow.document.close();
    printWindow.print();
  };

  if (loading) return <div className="p-6">Loading...</div>;

  return (
    <div className="p-6 max-w-5xl mx-auto">
      <h1 className="text-2xl font-bold mb-6">Order Fulfillment (Packing)</h1>
      
      {orders.length === 0 ? (
        <p className="text-gray-500">No paid orders waiting to be packed.</p>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => (
            <div key={order.id} className="border border-gray-200 p-4 rounded-lg flex justify-between items-center bg-white shadow-sm">
              <div>
                <h3 className="font-bold text-lg">#{order.id.slice(0, 8)}</h3>
                <p className="text-sm text-gray-600">{order.full_name}</p>
                <p className="text-xs text-gray-400">{order.items.length} items</p>
              </div>
              
              {/* HIDDEN QR CODE FOR PRINTING */}
              <div id={`qr-${order.id}`} style={{ display: 'none' }}>
                <QRCode value={order.id} size={250} />
              </div>

              <div className="flex gap-3">
                <button 
                  onClick={() => printSlip(order)}
                  className="flex items-center gap-2 px-3 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded text-sm font-medium"
                >
                  <Printer size={16} /> Print Slip
                </button>
                <button 
                  onClick={() => markAsPacked(order.id)}
                  className="flex items-center gap-2 px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded text-sm font-medium"
                >
                  <PackageCheck size={16} /> Mark Packed
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}