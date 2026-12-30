import * as React from "react";
import { Brand } from "@/components/brand";
import { Ticker } from "@/components/ticker";
import { LogIn, TriangleAlert, UserRound } from "lucide-react";
import { Button, Card, CardContent, Input, Label } from "@/components/ui";
import { login, loginStaff } from "@/lib/auth";
import { InstallAppButton } from "@/components/installApp";

/** 다음 로그인 때 다시 적지 않게 이 기기에 이름만 남긴다(비밀번호는 남기지 않는다) */
const NAME_KEY = "ras:name";
const savedName = () => { try { return localStorage.getItem(NAME_KEY) ?? ""; } catch { return ""; } };
const keepName = (v: string) => { try { if (v.trim()) localStorage.setItem(NAME_KEY, v.trim()); } catch { /* 저장이 막힌 브라우저 */ } };

/** 한글만 남긴다 — 입력 중인 자모는 지우지 않는다(작업허가서와 같다) */
const hangul = (v: string) => v.replace(/[^ㄱ-ㅎㅏ-ㅣ가-힣]/g, "");

/** 로그인(2026-12-30 작업허가서와 같은 화면) — 직원(이름·공용 비밀번호) / [관리자 로그인]을 누르면 같은 칸이 관리자용으로 바뀐다 */
export function LoginPage({ onSuccess }: { onSuccess: () => void }) {
  const [notice, setNotice] = React.useState("");
  /** 관리자가 직원 비밀번호를 정했는가 — 정하기 전에는 이름만으로 들어온다(null = 확인 중·확인 실패) */
  const [staff, setStaff] = React.useState<boolean | null>(null);
  React.useEffect(() => {
    fetch("/api/auth/notice").then((r) => r.json())
      .then((d: { notice?: string; staff?: boolean }) => { setNotice((d.notice ?? "").trim()); setStaff(!!d.staff); })
      .catch(() => undefined);
  }, []);
  const [admin, setAdmin] = React.useState(false);
  const [username, setUsername] = React.useState("admin");
  const [name, setName] = React.useState(savedName);
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const passwordRef = React.useRef<HTMLInputElement>(null);
  const nameOnly = !admin && staff === false;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!admin && !/^[가-힣]{2,20}$/.test(name)) return setError("이름은 한글로만 입력해 주세요.");
    setBusy(true);
    const res = admin ? await login(username, password) : await loginStaff(name, password);
    setBusy(false);
    if (!res.ok) {
      setError(res.message);
      setPassword("");
      passwordRef.current?.focus();
      return;
    }
    if (!admin) keepName(name);
    onSuccess();
  };

  const toggle = () => { setAdmin((v) => !v); setPassword(""); setError(null); };

  return (
    <div className="flex min-h-svh items-center justify-center bg-soft p-4">
      <div className="w-full max-w-sm space-y-4">
        {/* 머리 — BP 안전포털과 같은 짜임: 회사 로고 | 세로 구분선 | 서비스 이름 */}
        <h1 className="flex justify-center py-2"><Brand size="lg" /></h1>

        {/* 공지 — 작업중지권과 같은 전광판(2026-12-04) */}
        {notice && <Ticker text={`공지  ${notice}`} label="공지사항" mark="" />}

        <Card>
          <CardContent>
            {admin && <h2 className="mb-3.5 text-base font-extrabold">관리자 로그인</h2>}
            <form onSubmit={submit} className="grid gap-4">
              {admin && (
                <div className="grid gap-1.5">
                  <Label htmlFor="username">아이디</Label>
                  <Input id="username" name="username" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required />
                </div>
              )}
              {!admin && (
                <div className="grid gap-1.5">
                  <Label htmlFor="login-name">이름</Label>
                  <Input id="login-name" name="name" autoComplete="name" placeholder="예: 홍길동 (한글만)" value={name} onChange={(e) => setName(hangul(e.target.value))} />
                </div>
              )}
              <div className="grid gap-1.5">
                <Label htmlFor="password">비밀번호</Label>
                <Input
                  id="password" name="password" type="password" autoComplete="current-password" ref={passwordRef}
                  value={password} onChange={(e) => setPassword(e.target.value)} aria-invalid={!!error}
                  disabled={nameOnly} placeholder={nameOnly ? "지금은 이름만 입력하세요" : undefined}
                />
              </div>
              {error && (
                <div role="alert" className="flex items-start gap-2 rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
                  <TriangleAlert className="mt-0.5 size-4 shrink-0" />
                  <span className="min-w-0">{error}</span>
                </div>
              )}
              <Button type="submit" size="lg" className="w-full" disabled={busy || (!password && !nameOnly) || (admin ? !username : !name)}>
                <LogIn className="size-4" />
                {busy ? "확인 중…" : "로그인"}
              </Button>
            </form>
            <div className="my-4 flex items-center gap-3 text-xs text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">또는</div>
            <Button size="lg" variant="outline" className="w-full" disabled={busy} onClick={toggle}>
              {admin ? "직원으로 로그인" : <><UserRound className="size-4" />관리자 로그인</>}
            </Button>
          </CardContent>
        </Card>

        <InstallAppButton />
        <p className="text-center text-sm break-keep text-muted-foreground">{admin ? "서명은 직원으로 로그인해서 합니다." : "입력한 이름으로 내 서명함을 찾습니다."}</p>
      </div>
    </div>
  );
}
