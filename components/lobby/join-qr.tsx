"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";

export function JoinQr({ code, large = false }: { code: string; large?: boolean }) {
  const [src, setSrc] = useState<string | null>(null);
  const [url, setUrl] = useState("");

  useEffect(() => {
    const joinUrl = `${window.location.origin}/rum/${code}`;
    let active = true;
    void QRCode.toDataURL(joinUrl, {
      margin: 1,
      width: large ? 640 : 360,
      color: { dark: "#1b1713", light: "#f6f0e6" },
    }).then((dataUrl) => {
      if (active) {
        setSrc(dataUrl);
        setUrl(joinUrl);
      }
    });
    return () => {
      active = false;
    };
  }, [code, large]);

  return (
    <div className="flex flex-col items-center gap-2">
      <div
        className={`overflow-hidden rounded-[1.4rem] border border-line bg-card p-3 shadow-[0_16px_40px_#00000033] ${large ? "w-44" : "w-52"}`}
      >
        {src ? (
          <img src={src} alt={`QR-kod till rum ${code}`} className="h-auto w-full" />
        ) : (
          <div className="aspect-square w-full rounded-2xl bg-white" />
        )}
      </div>
      <p className="text-center text-sm font-semibold tracking-[0.28em]">{code}</p>
      {url ? <p className="max-w-xs break-all text-center text-xs text-foreground/60">{url}</p> : null}
    </div>
  );
}
