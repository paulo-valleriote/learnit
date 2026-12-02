import { Settings } from './Settings'

// Esqueleto das três colunas; o conteúdo chega com a fatia das Notas.
export function App() {
  return (
    <>
      <header className="titlebar">learn it</header>
      <div className="columns">
        <nav className="subjects" aria-label="Subjects">
          <h2>Subjects</h2>
          <Settings />
        </nav>
        <section className="notes" aria-label="Notes">
          <h2>Notes</h2>
        </section>
        <main className="sheet" />
      </div>
    </>
  )
}
