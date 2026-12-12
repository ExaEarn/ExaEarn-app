import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Info,
  QrCode,
  ScanLine,
  Send,
} from "lucide-react";
import jsQR from "jsqr";
import exaearnLogo from "../../assets/images/exaearn-logo.png";
import {
  createPaymentReference,
  formatPaymentAmount,
  parsePaymentAmount,
  parseWalletSendQrRequest,
} from "../../services/exaPayPaymentReviewModel.js";
import "./ExaPayTransferDraftPage.css";

const INVALID_WALLET_QR_MESSAGE = "This is not a supported ExaEarn wallet payment link. Signed SIMUSDT offline QR codes are simulation-only and cannot authorize a wallet send.";

function QrScannerDialog({ onScan, onClose }) {
  const videoRef = useRef(null);
  const onScanRef = useRef(onScan);
  const [cameraError, setCameraError] = useState("");
  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  useEffect(() => {
    let active = true;
    let stream = null;
    let frameId = 0;
    let timerId = 0;
    let detecting = false;
    const Detector = globalThis.BarcodeDetector;
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("Camera access is unavailable in this browser. You can paste the payment request below.");
      return () => { active = false; };
    }
    let detector = null;
    if (typeof Detector === "function") {
      try {
        detector = new Detector({ formats: ["qr_code"] });
      } catch {
        detector = null;
      }
    }
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!detector && !context) {
      setCameraError("Camera QR scanning is unavailable in this browser. You can paste the payment request below.");
      return () => { active = false; };
    }

    const startScanner = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();
        const scanFrame = async () => {
          if (!active || !videoRef.current || detecting) return;
          detecting = true;
          try {
            const currentVideo = videoRef.current;
            let value;
            if (detector) {
              const results = await detector.detect(currentVideo);
              value = results.find((result) => result.rawValue)?.rawValue;
            } else if (currentVideo.videoWidth && currentVideo.videoHeight) {
              const scale = Math.min(1, 640 / Math.max(currentVideo.videoWidth, currentVideo.videoHeight));
              canvas.width = Math.floor(currentVideo.videoWidth * scale);
              canvas.height = Math.floor(currentVideo.videoHeight * scale);
              context.drawImage(currentVideo, 0, 0, canvas.width, canvas.height);
              const image = context.getImageData(0, 0, canvas.width, canvas.height);
              value = jsQR(image.data, image.width, image.height, { inversionAttempts: "attemptBoth" })?.data;
            }
            if (value) {
              onScanRef.current(value);
              return;
            }
          } catch {
            if (active) setCameraError("The QR code could not be read. Try a clearer view or paste the request instead.");
            return;
          } finally {
            detecting = false;
          }
          if (active) {
            if (detector) frameId = window.requestAnimationFrame(scanFrame);
            else timerId = window.setTimeout(scanFrame, 120);
          }
        };
        if (detector) frameId = window.requestAnimationFrame(scanFrame);
        else timerId = window.setTimeout(scanFrame, 120);
      } catch (error) {
        if (active) setCameraError(error?.message || "Camera access was denied or unavailable. You can paste the payment request below.");
      }
    };

    void startScanner();
    return () => {
      active = false;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(timerId);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  return (
    <div
      className="exa-pay-draft__scanner-overlay"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <section className="exa-pay-draft__scanner" role="dialog" aria-modal="true" aria-labelledby="exa-pay-scanner-title">
        <header>
          <div>
            <h2 id="exa-pay-scanner-title">Scan QR payment request</h2>
            <p>Allow camera access and hold a payment QR code in view.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close QR scanner">×</button>
        </header>
        {cameraError ? (
          <div className="exa-pay-draft__scanner-error" role="alert">{cameraError}</div>
        ) : (
          <video ref={videoRef} autoPlay muted playsInline aria-label="Camera QR scanner" />
        )}
        <p className="exa-pay-draft__scanner-note">Scanning only reads the request. The wallet server must verify the recipient and provide a live quote before you can confirm a transfer.</p>
      </section>
    </div>
  );
}

function initialsFor(username) {
  return username
    .replace(/^@/, "")
    .split(/[._\s-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("") || "EX";
}

export default function ExaPayTransferDraftPage({ mode, initialDraft, initialWalletQrRequest = null, backLabel = "Back to ExaPay", onBack, onContinue, onWalletSend }) {
  const isQr = mode === "qr";
  const walletQrPrefill = isQr && initialWalletQrRequest?.identifier ? initialWalletQrRequest : null;
  const [recipient, setRecipient] = useState(
    !isQr && initialDraft?.channel === "online" ? initialDraft.recipient.username || "" : "",
  );
  const [amount, setAmount] = useState(
    initialDraft ? formatPaymentAmount(initialDraft.amountMinor, "") : "",
  );
  const [message, setMessage] = useState(initialDraft?.message || "");
  const [qrPayload, setQrPayload] = useState(walletQrPrefill?.payload || "");
  const [validatedQr, setValidatedQr] = useState(walletQrPrefill);
  const [error, setError] = useState("");
  const [scannerOpen, setScannerOpen] = useState(false);
  const amountResult = useMemo(() => parsePaymentAmount(amount), [amount]);

  function submitOnline(event) {
    event.preventDefault();
    const username = recipient.trim().replace(/^@/, "");
    if (!/^[A-Za-z0-9._-]{3,30}$/.test(username)) {
      setError("Enter a valid ExaEarn username. Identity still requires server verification.");
      return;
    }
    if (!amountResult.valid) {
      setError(amountResult.reason === "precision"
        ? "Use no more than 2 decimal places."
        : amountResult.reason === "maximum"
          ? "Enter a smaller amount."
          : "Enter an amount greater than zero.");
      return;
    }

    const reference = createPaymentReference("PAY");
    onContinue({
      idempotencyKey: createPaymentReference("IDEM"),
      reference,
      channel: "online",
      sourceAccount: { label: "ExaEarn Wallet" },
      recipient: {
        id: `entered:${username.toLowerCase()}`,
        displayName: `@${username}`,
        username,
        initials: initialsFor(username),
        verification: "user-entered",
      },
      amountMinor: amountResult.amountMinor,
      feeMinor: null,
      asset: { symbol: "simUSDT", precision: 2 },
      message: message.trim(),
      createdAt: Date.now(),
      expiresAt: null,
      simulation: true,
    });
  }

  function validateQr() {
    const request = parseWalletSendQrRequest(qrPayload);
    setError("");
    if (!request) {
      setValidatedQr(null);
      setError(INVALID_WALLET_QR_MESSAGE);
      return;
    }
    setValidatedQr(request);
  }

  function continueQr() {
    if (!validatedQr) {
      setError("Validate the payment request before continuing.");
      return;
    }
    if (validatedQr.expiresAt !== null && Date.now() >= validatedQr.expiresAt) {
      setValidatedQr(null);
      setError("This request has expired. Ask the sender for a new one.");
      return;
    }

    if (typeof onWalletSend !== "function") {
      setError("The verified wallet-send flow is unavailable. No transfer was started.");
      return;
    }
    onWalletSend({ ...validatedQr, payload: qrPayload.trim() });
  }

  return (
    <main className="exa-pay-draft">
      <div className="exa-pay-draft__shell">
        <header className="exa-pay-draft__header">
          <button type="button" className="exa-pay-draft__back" onClick={onBack} aria-label={backLabel} title={backLabel}>
            <ArrowLeft size={18} />
          </button>
          <div className="exa-pay-draft__brand">
            <img src={exaearnLogo} alt="" />
            <span><strong>ExaEarn</strong><small>EXAPAY</small></span>
          </div>
          <span className={`exa-pay-draft__simulation${isQr ? " is-wallet-send" : ""}`}><i />{isQr ? "Wallet Send" : "Simulation"}</span>
        </header>

        <div className="exa-pay-draft__heading">
          <span className={isQr ? "is-violet" : ""}>{isQr ? <QrCode size={21} /> : <Send size={20} />}</span>
          <div>
            <h1>{isQr ? "QR Payment" : "Online Transfer"}</h1>
            <p>{isQr ? "Scan an ExaEarn wallet link to prefill a verified internal transfer." : "Enter the recipient and amount for review."}</p>
          </div>
        </div>

        {isQr ? (
          <section className="exa-pay-draft__card">
            <div className="exa-pay-draft__notice">
              <Info size={18} />
              <p>A QR code only prefills the send form. The wallet server must verify the recipient, return a live quote, and you must confirm before any transfer is submitted. Signed SIMUSDT offline requests remain simulation-only.</p>
            </div>
            <label htmlFor="exa-pay-qr-payload">Payment request payload</label>
            <textarea
              id="exa-pay-qr-payload"
              value={qrPayload}
              onChange={(event) => {
                setQrPayload(event.target.value);
                setValidatedQr(null);
                setError("");
              }}
              placeholder="exaearn://pay?recipient=..."
              autoCapitalize="none"
              spellCheck="false"
            />
            <div className="exa-pay-draft__qr-actions">
              <button type="button" className="exa-pay-draft__secondary" onClick={() => { setError(""); setScannerOpen(true); }}>
                <ScanLine size={15} /> Scan with camera
              </button>
              <button type="button" className="exa-pay-draft__small-primary" onClick={validateQr}>Validate request</button>
            </div>
            {validatedQr ? (
              <div className="exa-pay-draft__validated" role="status">
                <CheckCircle2 size={20} />
                <div>
                  <strong>Request parsed · recipient not verified</strong>
                  <span>{validatedQr.identifierType === "username" ? "@" : ""}{validatedQr.identifier}{validatedQr.amount ? ` · ${validatedQr.amount}${validatedQr.asset ? ` ${validatedQr.asset}` : ""}` : ""}</span>
                  <small>{validatedQr.amount ? "The amount and asset are editable in Wallet Send." : "Choose an asset and enter an amount in Wallet Send."}</small>
                </div>
              </div>
            ) : null}
          </section>
        ) : (
          <form className="exa-pay-draft__card" onSubmit={submitOnline}>
            <label htmlFor="exa-pay-recipient">Recipient ExaEarn username</label>
            <input
              id="exa-pay-recipient"
              value={recipient}
              onChange={(event) => { setRecipient(event.target.value); setError(""); }}
              placeholder="@username"
              autoComplete="off"
              autoCapitalize="none"
            />
            <label htmlFor="exa-pay-amount">Payment amount · simUSDT</label>
            <input
              id="exa-pay-amount"
              value={amount}
              onChange={(event) => { setAmount(event.target.value); setError(""); }}
              placeholder="0.00"
              inputMode="decimal"
              autoComplete="off"
            />
            <label htmlFor="exa-pay-message">Message · optional</label>
            <input
              id="exa-pay-message"
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              placeholder="Add a note"
              maxLength={100}
            />
            <p className="exa-pay-draft__helper">Recipient identity and transfer fees require an online payment service. Neither is verified or quoted in this simulation.</p>
          </form>
        )}

        {error ? (
          <div className="exa-pay-draft__error" role="alert">
            <AlertCircle size={17} />
            <span>{error}</span>
          </div>
        ) : null}

        <footer className="exa-pay-draft__footer">
          <button
            type="button"
            className="exa-pay-draft__continue"
            onClick={isQr ? continueQr : submitOnline}
          >
            {isQr ? "Continue to Wallet Send" : "Review payment"} <ArrowRight size={17} />
          </button>
          <p>{isQr ? "QR scan does not send funds · server verification and explicit confirmation required" : "Simulation only · No real funds will move"}</p>
        </footer>
      </div>
      {scannerOpen ? (
        <QrScannerDialog
          onClose={() => setScannerOpen(false)}
          onScan={(value) => {
            setQrPayload(value);
            const request = parseWalletSendQrRequest(value);
            setValidatedQr(request);
            setError(request
              ? ""
              : INVALID_WALLET_QR_MESSAGE);
            setScannerOpen(false);
          }}
        />
      ) : null}
    </main>
  );
}
