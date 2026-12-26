/** Risco dourado que desliza até a opção escolhida, numa fila de opções do mesmo tamanho. */
export function Trilho({ opcoes, atual }: { opcoes: number; atual: number }) {
  return (
    <span
      aria-hidden
      style={{ width: `${100 / opcoes}%`, transform: `translateX(${atual * 100}%)` }}
      className="pointer-events-none absolute bottom-0 left-0 h-0.5 bg-amber-500 transition-transform duration-300 ease-saida motion-reduce:transition-none"
    />
  );
}
