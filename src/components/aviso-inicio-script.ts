/** "0" quando a última visita ao Início não tinha aviso nenhum para mostrar. */
export const AVISO_KEY = "resenha-aviso-inicio";

/**
 * Roda antes do React: guarda no Início o lugar do aviso (`.vaga-aviso`, em globals.css), para o mix não descer
 * quando ele aparece. Fica fora do componente porque o layout é do servidor.
 */
export const AVISO_SCRIPT = `try{if(location.pathname==="/"&&localStorage.getItem("${AVISO_KEY}")!=="0")document.documentElement.dataset.avisoInicio=""}catch(e){}`;
