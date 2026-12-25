import * as React from "react";
import { Brand } from "@/components/brand";
import { Ticker } from "@/components/ticker";
import { ChevronDown, Eye, LogIn, TriangleAlert } from "lucide-react";
import { Button, Card, CardContent, Input, Label } from "@/components/ui";
import { login, loginGuest } from "@/lib/auth";
import { InstallAppButton } from "@/components/installApp";

export function LoginPage({ onSuccess }: { onSuccess: () => void }) {
  const [notice, setNotice] = React.useState("");
  React.useEffect(() => { fetch("/api/auth/notice").then((r) => r.json()).then((d: { notice?: string }) => setNotice((d.notice ?? "").trim())).catch(() => undefined); }, []);
  const [username, setUsername] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState<"login" | "guest" | null>(null);
  // 직원 대부분은 게스트로 들어온다 — 게스트 접속을 위에 두고, 관리자 로그인은 눌러야 펼쳐진다(2026-12-25)
  const [adminOpen, setAdminOpen] = React.useState(false);
  const passwordRef = React.useRef<HTMLInputElement>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy("login");
    setError(null);
    const res = await login(username, password);
    setBusy(null);
    if (!res.ok) {
      setError(res.message);
      setPassword("");
      passwordRef.current?.focus();
      return;
    }
    onSuccess();
  };

  const errorBox = error && (
    <div role="alert" className="flex items-start gap-2 rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
      <TriangleAlert className="mt-0.5 size-4 shrink-0" />
      <span className="min-w-0">{error}</span>
    </div>
  );

  const guest = async () => {
    setBusy("guest");
    setError(null);
    const res = await loginGuest();
    setBusy(null);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    onSuccess();
  };

  return (
    <div className="flex min-h-svh items-center justify-center bg-soft p-4">
      <div className="w-full max-w-sm space-y-4">
        {/* 머리 — BP 안전포털과 같은 짜임: 회사 로고 | 세로 구분선 | 서비스 이름 */}
        <h1 className="flex justify-center py-2"><Brand size="lg" /></h1>

        {/* 공지 — 작업중지권과 같은 전광판(2026-12-04) */}
        {notice && <Ticker text={`공지  ${notice}`} label="공지사항" mark="" />}

        <Card>
          <CardContent className="grid gap-3">
            <Button size="lg" className="w-full" disabled={!!busy} onClick={() => void guest()}>
              <Eye className="size-4" />
              {busy === "guest" ? "접속 중…" : "게스트 접속"}
            </Button>
            <p className="text-center text-sm text-muted-foreground">게스트는 조회만 가능합니다.</p>
            {!adminOpen && errorBox}
          </CardContent>
        </Card>

        <InstallAppButton />

        <div className={adminOpen ? "rounded-2xl border bg-card p-4" : ""}>
          <Button
            variant="ghost"
            className="w-full text-muted-foreground"
            aria-expanded={adminOpen}
            aria-controls="admin-login"
            onClick={() => { setAdminOpen((v) => !v); setError(null); }}
          >
            관리자 로그인
            <ChevronDown className={adminOpen ? "rotate-180 transition-transform" : "transition-transform"} />
          </Button>
          {adminOpen && (
              <form onSubmit={submit} id="admin-login" className="mt-4 grid gap-4">
                <div className="grid gap-1.5">
                  <Label htmlFor="username">아이디</Label>
                  <Input
                    id="username"
                    name="username"
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    required
                    autoFocus
                  />
                </div>

                <div className="grid gap-1.5">
                  <Label htmlFor="password">비밀번호</Label>
                  <Input
                    id="password"
                    name="password"
                    type="password"
                    autoComplete="current-password"
                    ref={passwordRef}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    aria-invalid={!!error}
                    required
                  />
                </div>

                {errorBox}

                <Button type="submit" size="lg" disabled={!!busy || !password || !username}>
                  <LogIn className="size-3.5" />
                  {busy === "login" ? "확인 중…" : "로그인"}
                </Button>
              </form>
          )}
        </div>
      </div>
    </div>
  );
}
