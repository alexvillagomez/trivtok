type TrekkerLogoProps = {
  className?: string;
};

export function TrekkerLogo({ className = "" }: TrekkerLogoProps) {
  return (
    <img
      className={`trekker-logo ${className}`.trim()}
      src="/trekker-logo.svg"
      width="512"
      height="512"
      alt=""
      aria-hidden="true"
    />
  );
}
