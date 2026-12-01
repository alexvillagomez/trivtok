type RustyLogoProps = {
  className?: string;
};

export function RustyLogo({ className = "" }: RustyLogoProps) {
  return (
    <img
      className={`rusty-logo ${className}`.trim()}
      src="/rusty-logo.svg"
      width="512"
      height="512"
      alt=""
      aria-hidden="true"
    />
  );
}
