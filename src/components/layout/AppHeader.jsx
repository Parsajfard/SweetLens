// Header from the wireframes. User name/organisation are static placeholders.
export default function AppHeader() {
  return (
    <header className="app-header">
      <div className="brand">
        <span className="brand-word">SweetLens</span>
        <img className="brand-logo" src={`${import.meta.env.BASE_URL}sweetlens-logo-dark.png`} alt="" />
      </div>
      <nav className="main-nav">
        <span className="nav-tab active">Property Search</span>
        <span className="nav-tab disabled" title="Not available yet">
          Assessments
        </span>
      </nav>
      <div className="header-right">
        <span className="lang" title="French is not available yet">
          <b>EN</b>/FR
        </span>
        <span className="avatar">JM</span>
        <span className="user">
          <span className="user-name">Jordan Mills</span>
          <span className="user-org">Desjardin Agriculture</span>
        </span>
      </div>
    </header>
  );
}
