export function Container({ children, className = "", size = "xl" }) {
  const widths = {
    sm: "max-w-[var(--container-sm)]",
    md: "max-w-[var(--container-md)]",
    lg: "max-w-[var(--container-lg)]",
    xl: "max-w-[var(--container-xl)]"
  };

  return (
    <div className={`mx-auto w-full px-4 sm:px-6 lg:px-8 ${widths[size]} ${className}`}>
      {children}
    </div>
  );
}
