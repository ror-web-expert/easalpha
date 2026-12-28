"use client";
import { QrCode, Smartphone } from "lucide-react";
import type { WhatsappConnection } from "@/lib/types";
import { formatDateTime } from "@/lib/dates";
import { phoneLinkState } from "@/components/admin/marketing-helpers";
import { Button } from "@/components/ui";

export type PhoneLink = Pick<WhatsappConnection, "status" | "qr" | "phone" | "connected_at" | "last_error" | "linked" | "gateway_configured">;

/** The QR pairing flow of one linked phone: a restaurant's (Settings, WhatsApp) or EasAlpha's own (owner panel).
 *  The caller polls with phoneLinkPoll and passes what start, disconnect and try again do.
 *
 *  29 Dec 2026 review: a linked phone that lost its connection reads "Reconnecting" (it used to read "Not connected",
 *  and the page stopped checking); codes nobody scanned stop after about 160 seconds and the reason is shown here. */
export function PhoneLinkPanel({ c, whose, onStart, onLogout, onRetry, starting, loggingOut, retrying }: {
  c: PhoneLink; whose: string; onStart: () => void; onLogout: () => void; onRetry: () => void; starting?: boolean; loggingOut?: boolean; retrying?: boolean;
}) {
  const st = phoneLinkState(c);
  // Waiting for a scan: a code is showing, or WhatsApp is being asked for the first one.
  const waiting = st.kind === "scan" || (st.kind === "opening" && !c.linked);
  return (
    <div className="grid gap-4 md:grid-cols-[auto_1fr] md:items-start">
      {st.kind === "scan" && c.qr ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={c.qr} alt="WhatsApp pairing code" width={240} height={240} className="h-60 w-60 rounded-lg border bg-white p-2" />
      ) : (
        <div className="grid h-60 w-60 place-items-center rounded-lg border bg-muted px-4 text-center text-sm text-fg-muted">
          {st.kind === "connected" ? <Smartphone className="h-10 w-10 text-success" />
            : st.kind === "scan" ? "Preparing the code..."
            : st.kind === "opening" ? (c.linked ? "Connecting the phone..." : "Asking WhatsApp for a code...")
            : st.kind === "reconnecting" ? "Reconnecting..."
            : <QrCode className="h-10 w-10" />}
        </div>
      )}
      <div className="space-y-3 text-sm">
        {!c.gateway_configured ? (
          <p className="rounded-md bg-warning-soft px-3 py-2 text-warning-ink">The phone gateway is not configured on the server, so a phone cannot be linked yet. Set the gateway address in the server environment, or use the Meta Cloud API.</p>
        ) : null}
        {st.kind === "connected" ? (
          <>
            <p>Connected as <span className="font-medium tabular">{c.phone ?? "unknown number"}</span>{c.connected_at ? <span className="text-fg-secondary"> since {formatDateTime(c.connected_at)}</span> : null}.</p>
            <p className="text-fg-secondary">Messages go out from this number, even while the phone is off. Open WhatsApp on that phone at least once every 14 days: after that WhatsApp unlinks this device, and it has to be linked again here.</p>
          </>
        ) : st.kind === "scan" ? (
          <>
            <p className="font-medium">Scan with WhatsApp on the phone: Settings, Linked devices, Link a device.</p>
            <p className="text-fg-secondary">The code changes by itself. If nobody scans it in about two and a half minutes it stops, and Start pairing gives a new one.</p>
          </>
        ) : st.kind === "opening" ? (
          <p className="text-fg-secondary">{c.linked ? "The phone is linked and the connection to WhatsApp is opening. This takes a few seconds." : "Asking WhatsApp for a pairing code. This takes a few seconds."}</p>
        ) : st.kind === "reconnecting" ? (
          <p className="text-fg-secondary">The phone is linked. The connection to WhatsApp dropped and the server is opening it again by itself. Messages sent meanwhile wait and go out when it is back.</p>
        ) : st.kind === "stopped" ? (
          <p className="text-fg-secondary">The phone is linked, but the connection was stopped. Connect again uses the same link. Disconnect removes it, so the phone or another one can be linked from the start.</p>
        ) : st.kind === "unavailable" ? (
          <p className="text-fg-secondary">{c.gateway_configured ? "The WhatsApp server cannot be reached right now. This page checks again by itself." : "Linking a phone is not available on this server."}</p>
        ) : (
          <p className="text-fg-secondary">No phone is linked. Start pairing, then scan the code with {whose}.</p>
        )}
        {c.last_error && st.kind !== "connected" && c.gateway_configured ? (
          <p className={st.kind === "stopped" || st.kind === "unavailable" ? "rounded-md bg-danger-soft px-3 py-2 text-danger-ink" : "rounded-md bg-warning-soft px-3 py-2 text-warning-ink"}>{c.last_error}</p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          {st.kind === "connected" || st.kind === "reconnecting" || (st.kind === "opening" && c.linked) ? (
            <Button variant="destructive" size="sm" loading={loggingOut} onClick={onLogout}>Disconnect</Button>
          ) : st.kind === "stopped" ? (
            <>
              <Button size="sm" loading={starting} onClick={onStart}>Connect again</Button>
              <Button variant="destructive" size="sm" loading={loggingOut} onClick={onLogout}>Disconnect</Button>
            </>
          ) : st.kind === "unavailable" ? (
            <Button size="sm" loading={retrying} disabled={!c.gateway_configured} onClick={onRetry}>Try again</Button>
          ) : (
            <>
              <Button size="sm" loading={starting || waiting} disabled={!c.gateway_configured} onClick={onStart}>{waiting ? "Waiting for the phone" : "Start pairing"}</Button>
              {waiting ? <Button variant="ghost" size="sm" loading={loggingOut} onClick={onLogout}>Cancel</Button> : null}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
