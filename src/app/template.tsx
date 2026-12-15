/** Recria a cada troca de página, então a animação de entrada roda sempre. */
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="page-enter">{children}</div>;
}
