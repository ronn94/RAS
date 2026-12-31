/** 직원이 이 기기에서 서명 알림을 받는 상태(2026-12-31). 관리자 알림과 같은 브라우저 구독을 쓰므로, 끌 때 구독은 두고 서버 기록만 지운다 */
import * as React from "react";
import { api } from "@/lib/db";
import { currentSubscription, pushSupported, subscribeBrowser } from "@/lib/push";

type Info = { on: boolean; mine: boolean; when: string; publicKey: string };
export function useStaffPush() {
  const [info, setInfo] = React.useState<Info | null>(null);
  const [busy, setBusy] = React.useState(false), [error, setError] = React.useState("");
  const load = React.useCallback(async () => {
    const sub = await currentSubscription().catch(() => null);
    setInfo(await api<Info>(`/me/push${sub ? `?endpoint=${encodeURIComponent(sub.endpoint)}` : ""}`));
  }, []);
  React.useEffect(() => { load().catch(() => undefined); }, [load]);
  const toggle = async () => {
    if (!info) return;
    setBusy(true); setError("");
    try {
      const sub = info.mine ? await currentSubscription() : await subscribeBrowser(info.publicKey);
      if (sub) await api("/me/push", { method: info.mine ? "DELETE" : "PUT", body: JSON.stringify(sub.toJSON()) });
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };
  return { ready: !!info, on: !!info?.on, mine: !!info?.mine, when: info?.when || "정한 시각에", supported: pushSupported(), busy, error, toggle };
}
