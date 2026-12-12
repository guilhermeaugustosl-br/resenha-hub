import { startTransition, type FormEvent } from "react";

/**
 * O React 19 limpa o formulário depois de cada envio por `action`, inclusive
 * quando o servidor devolve erro: a pessoa perdia o e-mail digitado depois de
 * errar a senha. Use em `onSubmit` junto com `action` (o `action` continua
 * para o React marcar o formulário como pendente e não enviar antes de
 * carregar): envia pelo mesmo caminho, mas sem limpar os campos.
 */
export function keepValues(action: (form: FormData) => void) {
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLElement | null;
    const form = new FormData(e.currentTarget, submitter);
    startTransition(() => action(form));
  };
}
