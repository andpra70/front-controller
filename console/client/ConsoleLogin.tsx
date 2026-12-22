import { apiUrl } from './api'

export default function ConsoleLogin({ loading, unavailable }: { loading: boolean; unavailable: boolean }) {
  return (
    <main className="console-login">
      <section>
        <h1>Front Controller</h1>
        {loading ? <p role="status">Verifica della sessione…</p> : <>
          {unavailable && <p role="alert">La verifica della sessione non è riuscita.</p>}
          <a className="tool-button" href={apiUrl('auth/login').href}>Accedi con Google</a>
        </>}
      </section>
    </main>
  )
}
