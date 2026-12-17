function HeaderAction({label,onClick,disabled,children}) {
  return (
    <button type="button" className="workspace-icon-button" aria-label={label} title={label} onClick={onClick} disabled={disabled}>
      <svg aria-hidden="true" focusable="false" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        {children}
      </svg>
    </button>
  );
}

export default function WorkspaceHeader({title,description,onSignOut,onRefresh,signingOut=false}) {
  return (
    <header className="workspace-header portal-sticky-header">
      <div className="portal-header-heading">
        <h1>{title}</h1>
        {description&&<p>{description}</p>}
      </div>
      <div className="portal-header-actions">
        {onRefresh&&<HeaderAction label="Refresh workspace" onClick={onRefresh}>
          <path d="M20 8a8 8 0 1 0 .1 7M20 3v5h-5"/>
        </HeaderAction>}
        <HeaderAction label={signingOut?"Signing out":"Sign out"} onClick={onSignOut} disabled={signingOut}>
          <path d="M11 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h6m3-4 4-4-4-4m4 4H9"/>
        </HeaderAction>
      </div>
    </header>
  );
}
