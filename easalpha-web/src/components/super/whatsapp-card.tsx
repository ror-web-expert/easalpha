"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Smartphone } from "lucide-react";
import { errorMessage } from "@/lib/api";
import type { SuperWhatsappConnection } from "@/lib/types";
import { toast } from "@/store/toast";
import { useSuperApi, superKey } from "@/components/super/api";
import { phoneLinkPoll } from "@/components/admin/marketing-helpers";
import { PhoneLinkPanel } from "@/components/admin/whatsapp-phone-link";
import { Badge, Card, CardBody, CardHeader, CardTitle } from "@/components/ui";

/** EasAlpha's own WhatsApp phone, linked by QR code like a restaurant's. Login and invitation codes go out from it and
 *  from no restaurant's phone: whoever holds the sending phone reads the codes it sends (29 Dec 2026 review). */
export function SuperWhatsappCard({ className }: { className?: string }) {
  const sapi = useSuperApi();
  const qc = useQueryClient();
  const key = superKey("whatsapp_connection");
  const connection = useQuery({ queryKey: key, queryFn: () => sapi<SuperWhatsappConnection>("/super/whatsapp/connection"), refetchInterval: (q) => phoneLinkPoll(q.state.data) });
  // The answer of start and disconnect is the new state, so the card shows it at once and keeps asking from there.
  const act = (path: string) => ({
    mutationFn: () => sapi<SuperWhatsappConnection>(path, { method: "POST", body: {} }),
    onSuccess: (data: SuperWhatsappConnection) => qc.setQueryData(key, data),
    onError: (e: unknown) => toast.error("Action failed", errorMessage(e)),
  });
  const start = useMutation(act("/super/whatsapp/connection/start"));
  const logout = useMutation(act("/super/whatsapp/connection/logout"));
  const c = connection.data;
  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Smartphone className="h-4 w-4 text-primary" /> EasAlpha&apos;s WhatsApp for login codes</CardTitle>
        {c ? <Badge variant={c.codes_available ? "success" : "danger"}>{c.codes_available ? "Codes can be sent" : "Codes cannot be sent"}</Badge> : null}
      </CardHeader>
      <CardBody className="space-y-4">
        <p className="text-sm text-fg-secondary">Login and invitation codes go out from this number and never from a restaurant&apos;s phone, because whoever holds the sending phone can read the codes it sends. Link a number that belongs to EasAlpha. While no number is linked, signing in with a phone code is switched off and people are told to use their email and password.</p>
        {connection.isLoading ? <p className="text-sm text-fg-muted">Checking the connection...</p>
          : connection.isError ? <p className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger-ink">Could not read the connection: {errorMessage(connection.error)}</p>
          : c ? (
            <>
              {c.cloud_configured ? <p className="rounded-md bg-primary-soft px-3 py-2 text-sm text-primary-ink">The Meta Cloud API is set up on the server, so codes go through it and this phone is not needed.</p> : null}
              <PhoneLinkPanel c={c} whose="EasAlpha's WhatsApp" starting={start.isPending} loggingOut={logout.isPending} retrying={connection.isFetching}
                onStart={() => start.mutate()} onRetry={() => connection.refetch()}
                onLogout={() => logout.mutate(undefined, { onSuccess: () => toast.success(c.linked ? "Phone disconnected" : "Pairing stopped") })} />
              <div className="flex flex-wrap gap-x-6 gap-y-1 border-t pt-3 text-sm">
                <span className="text-fg-muted">Codes in the last 24 hours</span>
                <span><span className="font-medium tabular">{c.codes.sent}</span> sent</span>
                <span><span className="font-medium tabular">{c.codes.waiting}</span> waiting</span>
                <span className={c.codes.failed ? "text-danger" : undefined}><span className="font-medium tabular">{c.codes.failed}</span> failed</span>
                <span className={c.codes.not_sent ? "text-warning-ink" : undefined}><span className="font-medium tabular">{c.codes.not_sent}</span> not sent, no sender</span>
              </div>
            </>
          ) : null}
      </CardBody>
    </Card>
  );
}
