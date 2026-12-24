import { useState, type FormEvent } from "react";
import { api } from "../api";

/** Single password screen. autocomplete lets iCloud Keychain remember it. */
export function Login({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.login(password);
      onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="login">
      <form onSubmit={submit} className="login-card">
        <img src="/icon-192.png" alt="" width={64} height={64} />
        <h1>Budget</h1>
        <p className="muted small">Tes données sont protégées. Entre ton mot de passe une fois, l'iPhone le retient.</p>
        <input type="text" name="username" autoComplete="username" value="user" readOnly hidden />
        <input className="text-field" type="password" name="password" autoComplete="current-password"
          placeholder="Mot de passe" value={password} autoFocus
          onChange={(e) => { setPassword(e.target.value); setError(""); }} />
        {error && <p className="form-error">✕ {error}</p>}
        <button className="login-btn" disabled={busy || !password}>{busy ? "…" : "Entrer"}</button>
      </form>
    </main>
  );
}
