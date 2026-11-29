/** Shown the instant a staff screen is opened, while its data loads; the side menu and tab bar stay in place. */
export default function Loading() {
  return (
    <main className="adm-main adm-skeleton" aria-busy="true" aria-label="جارٍ التحميل">
      <div className="sk sk-title" />
      <div className="sk sk-line" />
      <div className="sk-grid"><div className="sk sk-tile" /><div className="sk sk-tile" /><div className="sk sk-tile" /><div className="sk sk-tile" /></div>
      <div className="sk sk-card" />
      <div className="sk sk-card" />
    </main>
  )
}
