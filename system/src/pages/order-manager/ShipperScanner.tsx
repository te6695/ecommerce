import { useState, useEffect, useRef } from "react";
import api from "../../api/axios";
import { ScanLine, CheckCircle2, XCircle, MapPin, Camera } from "lucide-react";
import { Html5Qrcode } from "html5-qrcode"; // <-- IMPORT THIS

export default function ShipperScanner() {
  const [barcode, setBarcode] = useState("");
  const [scanResult, setScanResult] = useState<any>(null);
  const [error, setError] = useState("");
  const [isScanning, setIsScanning] = useState(false);
  
  const inputRef = useRef<HTMLInputElement>(null);
  const scannerRef = useRef<Html5Qrcode | null>(null);

  // Manual Input Fallback
  const handleManualScan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!barcode.trim()) return;
    verifyOrder(barcode.replace(/\*/g, "").trim());
    setBarcode("");
  };

  const verifyOrder = async (orderId: string) => {
    setError("");
    setScanResult(null);

    try {
      const res = await api.post("/store/manage/orders/scan/", { order_id: orderId });
      setScanResult(res.data);
      // Play a success sound here if you want
    } catch (err: any) {
      setError(err.response?.data?.error || "Failed to verify order.");
    }
  };

  // Start Camera Scanner
    // Start Camera Scanner
  const startCamera = () => {
    setError("");
    setScanResult(null);
    setIsScanning(true); // This tells React to render <div id="reader">
    
    // Wait a moment for React to actually put the div on the screen
    setTimeout(async () => {
      try {
        const html5QrCode = new Html5Qrcode("reader");
        scannerRef.current = html5QrCode;

        await html5QrCode.start(
          { facingMode: "environment" }, // Use back camera
          {
            fps: 10,
            qrbox: { width: 250, height: 250 },
          },
          (decodedText) => {
            // Success! 
            stopCamera();
            verifyOrder(decodedText);
          },
          (errorMessage) => {
            // Ignore scan errors (happens every frame before a code is found)
          }
        );
      } catch (err: any) {
        console.error("Camera Error Details:", err.name, err.message);
        setError(`Camera error: ${err.message || "Could not access camera"}`);
        setIsScanning(false);
      }
    }, 300); // 300ms is usually enough for React to catch up
  };
  const stopCamera = async () => {
    if (scannerRef.current) {
      try {
        await scannerRef.current.stop();
        scannerRef.current.clear();
      } catch (e) {
        console.error("Failed to stop scanner", e);
      }
      setIsScanning(false);
    }
  };

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (scannerRef.current) stopCamera();
    };
  }, []);

  return (
    <div className="p-4 sm:p-6 max-w-2xl mx-auto flex flex-col items-center justify-center min-h-[80vh]">
      
      <div className="w-full bg-white border border-gray-200 p-6 sm:p-8 rounded-xl shadow-lg text-center">
        <ScanLine size={48} className="mx-auto text-blue-600 mb-4" />
        <h1 className="text-2xl font-bold mb-2">Shipper Scanner</h1>
        <p className="text-gray-500 mb-6 text-sm">Scan the QR code on the package to load the order.</p>

        {/* --- CAMERA SCANNER UI --- */}
        {isScanning ? (
          <div className="mb-6 rounded-lg overflow-hidden border-2 border-blue-500 bg-black relative">
            <div id="reader" className="w-full"></div>
            <button 
              onClick={stopCamera}
              className="absolute top-2 right-2 bg-red-600 text-white px-3 py-1 rounded text-xs font-bold"
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            onClick={startCamera}
            className="w-full flex items-center justify-center gap-2 bg-gray-900 text-white px-6 py-4 rounded-lg font-bold hover:bg-black mb-6 transition"
          >
            <Camera size={20} /> Open Camera to Scan
          </button>
        )}

        <div className="flex items-center my-4">
          <div className="flex-1 border-t border-gray-300"></div>
          <span className="px-3 text-gray-400 text-xs font-medium uppercase">Or enter manually</span>
          <div className="flex-1 border-t border-gray-300"></div>
        </div>

        {/* --- MANUAL INPUT UI --- */}
        <form onSubmit={handleManualScan} className="flex gap-2">
          <input
            ref={inputRef}
            type="text"
            value={barcode}
            onChange={(e) => setBarcode(e.target.value)}
            placeholder="Paste Order ID..."
            className="flex-1 border-2 border-gray-300 rounded-lg px-4 py-3 text-sm font-mono focus:outline-none focus:border-blue-500"
          />
          <button type="submit" className="bg-blue-600 text-white px-6 py-3 rounded-lg font-bold hover:bg-blue-700">
            Verify
          </button>
        </form>

        {/* --- RESULTS UI --- */}
        {error && (
          <div className="mt-6 flex items-start gap-3 p-4 bg-red-50 text-red-700 border border-red-200 rounded-lg text-left">
            <XCircle size={20} className="shrink-0 mt-0.5" />
            <p className="font-medium text-sm">{error}</p>
          </div>
        )}

        {scanResult && (
          <div className="mt-6 flex flex-col items-start gap-3 p-5 bg-green-50 text-green-800 border border-green-200 rounded-lg text-left animate-in fade-in slide-in-from-bottom-4">
            <div className="flex items-center gap-2 w-full border-b border-green-200 pb-2 mb-1">
              <CheckCircle2 size={20} className="text-green-600" />
              <h3 className="font-bold text-lg">Order Dispatched</h3>
            </div>
            <p className="text-sm"><strong>Customer:</strong> {scanResult.customer_name}</p>
            <div className="flex items-start gap-1 text-sm">
              <MapPin size={16} className="mt-0.5 shrink-0" />
              <p>{scanResult.address}</p>
            </div>
            <p className="text-xs text-green-600 mt-2 font-mono bg-green-100 px-2 py-1 rounded">ID: {scanResult.order_id}</p>
          </div>
        )}
      </div>
    </div>
  );
}