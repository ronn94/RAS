import * as React from "react";
import { Brand } from "@/components/brand";
import { Ticker } from "@/components/ticker";
import { ChevronDown, Eye, LogIn, TriangleAlert } from "lucide-react";
import { Button, Card, CardContent, Input, Label } from "@/components/ui";
import { login, loginGuest, loginStaff } from "@/lib/auth";
import { InstallAppButton } from "@/components/installApp";

/** 다음 로그인 때 다시 적지 않게 이 기기에 이름만 남긴다(비밀번호는 남기지 않는다) */
const NAME_KEY = "ras:name";
const savedName = () => { try { return localStorage.getItem(NAME_KEY) ?? ""; } catch { return ""; } };
const keepName = (v: string) => { try { if (v.trim()) localStorage.setItem(NAME_KEY, v.trim()); } catch { /* 저장이 막힌 브라우저 */ } };

export function LoginPage({ onSuccess }: { onSuccess: () => void }) {
  const [notice, setNotice] = React.useState("");
  /** 관리자가 직원 비밀번호를 정했는가 — 정했으면 이름·비밀번호 칸, 아니면 예전 게스트 접속(null = 확인 중) */
  const [staff, setStaff] = React.useState<boolean | null>(null);
  React.useEffect(() => {
    fetch("/api/auth/notice").then((r) => r.json())
      .then((d: { notice?: string; staff?: boolean }) => { setNotice((d.notice ?? "").trim()); setStaff(!!d.staff); })
      .catch(() => setStaff(false));
  }, []);
  const [name, setName] = React.useState(savedName);
  const [staffPw, setStaffPw] = React.useState("");
  const [username, setUsername] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState<"login" | "guest" | "staff" | null>(null);
  // 대부분 직원으로 들어온다 — 직원 칸(또는 게스트 접속)을 위에 두고, 관리자 로그인은 눌러야 펼쳐진다(2026-12-25)
  const [adminOpen, setAdminOpen] = React.useState(false);
  const passwordRef = React.useRef<HTMLInputElement>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy("login");
    setError(null);
    const res = await login(username, password, name);
    setBusy(null);
    if (!res.ok) {
      setError(res.message);
      setPassword("");
      passwordRef.current?.focus();
      return;
    }
    keepName(name);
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

  const staffLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy("staff");
    setError(null);
    const res = await loginStaff(name, staffPw);
    setBusy(null);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    keepName(name);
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
            {staff === null ? <p className="py-6 text-center text-sm text-muted-foreground">불러오는 중…</p> : staff ? (
              <form onSubmit={staffLogin} className="grid gap-4">
                <div className="grid gap-1.5">
                  <Label htmlFor="staff-name">이름</Label>
                  <Input id="staff-name" name="name" autoComplete="name" maxLength={20} placeholder="본인 이름" value={name} onChange={(e) => setName(e.target.value)} required />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="staff-password">비밀번호</Label>
                  <Input id="staff-password" name="password" type="password" autoComplete="current-password" value={staffPw} onChange={(e) => setStaffPw(e.target.value)} required />
                </div>
                <Button type="submit" size="lg" className="w-full" disabled={!!busy || !name.trim() || !staffPw}>
                  <LogIn className="size-4" />
                  {busy === "staff" ? "확인 중…" : "로그인"}
                </Button>
                <p className="text-center text-sm break-keep text-muted-foreground">문서에 적힌 이름과 같아야 내 서명함에 나옵니다.</p>
              </form>
            ) : (
              <>
                <Button size="lg" className="w-full" disabled={!!busy} onClick={() => void guest()}>
                  <Eye className="size-4" />
                  {busy === "guest" ? "접속 중…" : "게스트 접속"}
                </Button>
                <p className="text-center text-sm text-muted-foreground">게스트는 조회만 가능합니다.</p>
              </>
            )}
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

                <div className="grid gap-1.5">
                  <Label htmlFor="admin-name">이름 (선택)</Label>
                  <Input id="admin-name" name="name" autoComplete="off" maxLength={20} placeholder="적으면 내 서명함이 열립니다" value={name} onChange={(e) => setName(e.target.value)} />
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
