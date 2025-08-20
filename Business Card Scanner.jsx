import React, { useCallback, useMemo, useRef, useState } from "react";
import Tesseract from "tesseract.js";

// ========================= CONFIG =========================
// Set this to your backend base URL. Example:
// const BACKEND_URL = "https://myapp.onrender.com";
const BACKEND_URL = "http://localhost:8000";
// Country code that will be prefixed if a number starts without +country.
const DEFAULT_COUNTRY_CODE = "+91";

// ========================= HELPERS =========================
function extractPhoneCandidates(text) {
  // Find phone-like strings (supports +, spaces, dashes). Avoid emails.
  const regex = /(?<!\w)(?:\+?\d[\d\s\-()]{7,}\d)(?!\w)/g;
  const matches = text.match(regex) || [];
  // Clean and normalize
  const normalized = matches
    .map((raw) => normalizePhone(raw))
    .filter(Boolean);
  // unique
  return Array.from(new Set(normalized));
}

function normalizePhone(raw) {
  if (!raw) return null;
  let s = String(raw)
    .replace(/[\s\-()]/g, "")
    .replace(/[\.]/g, "");

  // Remove leading 0s if they follow a country code or if length is large
  // Keep plus if present
  if (s.startsWith("+")) {
    // already in international-ish format
    return s;
  }

  // If it's 10 digits (common in India), add default country code
  const digitsOnly = s.replace(/\D/g, "");
  if (digitsOnly.length === 10) {
    return DEFAULT_COUNTRY_CODE + digitsOnly;
  }

  // If it already looks like a long international number without plus
  if (digitsOnly.length >= 11 && digitsOnly.length <= 15) {
    return "+" + digitsOnly;
  }

  // Fallback: if it has at least 8 digits, return compacted
  if (digitsOnly.length >= 8) {
    return digitsOnly;
  }

  return null;
}

async function checkContact(phone) {
  const url = `${BACKEND_URL}/check_contact?phone=${encodeURIComponent(phone)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Backend error: ${res.status}`);
  return res.json();
}

async function addContact(payload) {
  const url = `${BACKEND_URL}/add_contact`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`Add contact failed: ${res.status}`);
  return res.json();
}

// ========================= UI =========================
export default function App() {
  const fileInputRef = useRef(null);
  const [imageUrl, setImageUrl] = useState("");
  const [ocrText, setOcrText] = useState("");
  const [progress, setProgress] = useState(0);
  const [isOcrRunning, setIsOcrRunning] = useState(false);

  const [candidates, setCandidates] = useState([]);
  const [selectedPhone, setSelectedPhone] = useState("");

  const [checking, setChecking] = useState(false);
  const [checkResult, setCheckResult] = useState(null); // {exists: bool, ...}
  const [error, setError] = useState("");

  const [addPayload, setAddPayload] = useState({ name: "", phone: "", email: "", company: "" });
  const [adding, setAdding] = useState(false);
  const [addMsg, setAddMsg] = useState("");

  const onPickClick = useCallback(() => fileInputRef.current?.click(), []);

  const onFileSelected = useCallback((e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setError("");
    const url = URL.createObjectURL(f);
    setImageUrl(url);
    runOCR(f);
  }, []);

  const onDrop = useCallback((e) => {
    e.preventDefault();
    const f = e.dataTransfer.files?.[0];
    if (!f) return;
    setError("");
    const url = URL.createObjectURL(f);
    setImageUrl(url);
    runOCR(f);
  }, []);

  const onDragOver = useCallback((e) => {
    e.preventDefault();
  }, []);

  const runOCR = useCallback(async (file) => {
    setIsOcrRunning(true);
    setProgress(0);
    setOcrText("");
    setCandidates([]);
    setSelectedPhone("");
    setCheckResult(null);

    try {
      const { data } = await Tesseract.recognize(file, "eng", {
        logger: (m) => {
          if (m.status === "recognizing text" && m.progress) {
            setProgress(Math.round(m.progress * 100));
          }
        },
      });
      const text = data.text || "";
      setOcrText(text);
      const cands = extractPhoneCandidates(text);
      setCandidates(cands);
      if (cands.length) {
        setSelectedPhone(cands[0]);
        setAddPayload((prev) => ({ ...prev, phone: cands[0] }));
      }
    } catch (err) {
      console.error(err);
      setError("OCR failed. Try a clearer image or different card.");
    } finally {
      setIsOcrRunning(false);
    }
  }, []);

  const doCheck = useCallback(async () => {
    if (!selectedPhone) return;
    setChecking(true);
    setError("");
    setCheckResult(null);
    try {
      const result = await checkContact(selectedPhone);
      setCheckResult(result);
      if (!result?.exists) {
        setAddPayload((prev) => ({ ...prev, phone: selectedPhone }));
      }
    } catch (e) {
      console.error(e);
      setError("Could not reach backend. Check BACKEND_URL and CORS.");
    } finally {
      setChecking(false);
    }
  }, [selectedPhone]);

  const canAdd = useMemo(() => {
    return addPayload.phone && addPayload.name;
  }, [addPayload]);

  const doAdd = useCallback(async () => {
    if (!canAdd) return;
    setAdding(true);
    setAddMsg("");
    setError("");
    try {
      const resp = await addContact(addPayload);
      setAddMsg("Contact added successfully.");
      setCheckResult({ exists: true, ...addPayload });
    } catch (e) {
      console.error(e);
      setError("Add failed. Ensure backend /add_contact accepts JSON.");
    } finally {
      setAdding(false);
    }
  }, [addPayload, canAdd]);

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900">
      <div className="max-w-5xl mx-auto p-6">
        <header className="flex items-center justify-between mb-6">
          <h1 className="text-2xl font-bold">Business Card Scanner (Web)</h1>
          <a
            href="#"
            className="text-sm text-blue-600 hover:underline"
            onClick={(e) => {
              e.preventDefault();
              alert(`Set BACKEND_URL inside the source to your API base.\nCurrent: ${BACKEND_URL}`);
            }}
          >
            Backend: {BACKEND_URL}
          </a>
        </header>

        {/* Upload / Drop Zone */}
        <div
          onDrop={onDrop}
          onDragOver={onDragOver}
          className="border-2 border-dashed border-gray-300 rounded-2xl p-8 bg-white shadow-sm flex flex-col items-center justify-center gap-4"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={onFileSelected}
            className="hidden"
          />
          <button
            onClick={onPickClick}
            className="px-4 py-2 rounded-xl bg-blue-600 text-white hover:bg-blue-700 shadow"
          >
            Upload Business Card Image
          </button>
          <p className="text-sm text-gray-500">…or drag & drop an image here</p>
        </div>

        {/* Preview + Progress */}
        {imageUrl && (
          <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white rounded-2xl p-4 shadow-sm">
              <h2 className="font-semibold mb-3">Preview</h2>
              <img src={imageUrl} alt="card" className="w-full h-auto rounded-xl" />
            </div>

            <div className="bg-white rounded-2xl p-4 shadow-sm">
              <h2 className="font-semibold mb-3">OCR</h2>
              {isOcrRunning ? (
                <div>
                  <div className="w-full bg-gray-200 rounded-full h-3">
                    <div
                      className="bg-blue-600 h-3 rounded-full transition-all"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                  <p className="text-sm text-gray-600 mt-2">Recognizing text… {progress}%</p>
                </div>
              ) : (
                <textarea
                  className="w-full h-48 p-3 border rounded-xl text-sm"
                  value={ocrText}
                  readOnly
                />
              )}
            </div>
          </div>
        )}

        {/* Candidates & Check */}
        {candidates.length > 0 && (
          <div className="mt-6 bg-white rounded-2xl p-4 shadow-sm">
            <h2 className="font-semibold mb-3">Detected Phone Numbers</h2>
            <div className="flex flex-wrap gap-3">
              {candidates.map((c) => (
                <label key={c} className={`px-3 py-1 rounded-full border cursor-pointer ${selectedPhone === c ? "bg-blue-50 border-blue-600" : "bg-gray-50"}`}>
                  <input
                    type="radio"
                    name="phone"
                    className="mr-2"
                    checked={selectedPhone === c}
                    onChange={() => setSelectedPhone(c)}
                  />
                  {c}
                </label>
              ))}
            </div>
            <div className="mt-4">
              <button
                onClick={doCheck}
                disabled={!selectedPhone || checking}
                className="px-4 py-2 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {checking ? "Checking…" : "Check in Database"}
              </button>
            </div>
          </div>
        )}

        {/* Result */}
        {checkResult && (
          <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white rounded-2xl p-4 shadow-sm">
              <h2 className="font-semibold mb-3">Database Result</h2>
              {checkResult.exists ? (
                <div className="space-y-1 text-sm">
                  <p><span className="font-medium">Status:</span> Found</p>
                  {checkResult.name && <p><span className="font-medium">Name:</span> {checkResult.name}</p>}
                  {checkResult.phone && <p><span className="font-medium">Phone:</span> {checkResult.phone}</p>}
                  {checkResult.email && <p><span className="font-medium">Email:</span> {checkResult.email}</p>}
                  {checkResult.company && <p><span className="font-medium">Company:</span> {checkResult.company}</p>}
                </div>
              ) : (
                <p className="text-sm">Not in database. You can add it below.</p>
              )}
            </div>

            {!checkResult.exists && (
              <div className="bg-white rounded-2xl p-4 shadow-sm">
                <h2 className="font-semibold mb-3">Add Contact</h2>
                <div className="grid grid-cols-1 gap-3">
                  <input
                    className="border rounded-xl p-2"
                    placeholder="Name (required)"
                    value={addPayload.name}
                    onChange={(e) => setAddPayload((p) => ({ ...p, name: e.target.value }))}
                  />
                  <input
                    className="border rounded-xl p-2"
                    placeholder="Phone"
                    value={addPayload.phone}
                    onChange={(e) => setAddPayload((p) => ({ ...p, phone: e.target.value }))}
                  />
                  <input
                    className="border rounded-xl p-2"
                    placeholder="Email"
                    value={addPayload.email}
                    onChange={(e) => setAddPayload((p) => ({ ...p, email: e.target.value }))}
                  />
                  <input
                    className="border rounded-xl p-2"
                    placeholder="Company"
                    value={addPayload.company}
                    onChange={(e) => setAddPayload((p) => ({ ...p, company: e.target.value }))}
                  />
                  <button
                    disabled={!canAdd || adding}
                    onClick={doAdd}
                    className="px-4 py-2 rounded-xl bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60"
                  >
                    {adding ? "Adding…" : "Add to Database"}
                  </button>
                  {addMsg && <p className="text-emerald-700 text-sm">{addMsg}</p>}
                </div>
              </div>
            )}
          </div>
        )}

        {error && (
          <div className="mt-6 bg-red-50 border border-red-200 text-red-800 rounded-2xl p-4">
            {error}
          </div>
        )}

        {/* Tips */}
        <div className="mt-8 text-sm text-gray-600">
          <h3 className="font-semibold mb-2">Notes</h3>
          <ul className="list-disc ml-6 space-y-1">
            <li>
              This app performs OCR entirely in the browser using Tesseract.js. No images are
              uploaded unless you press <em>Check in Database</em> or <em>Add Contact</em>.
            </li>
            <li>
              Update <code>BACKEND_URL</code> at the top of the file. Ensure your backend allows CORS
              (e.g., FastAPI <code>fastapi.middleware.cors</code> with <code>allow_origins=["*"]</code> while testing).
            </li>
            <li>
              Phone normalization uses a simple heuristic and defaults to {DEFAULT_COUNTRY_CODE}. Adjust as needed.
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}
