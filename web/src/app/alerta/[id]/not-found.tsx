import styles from './dossier.module.css';

// Id inexistente ou fora do formato: mesma mensagem do app.
export default function AlertNotFound() {
  return (
    <main className={styles.main}>
      <section className={styles.card}>
        <h1 className={styles.title}>Dossiê não encontrado</h1>
        <p className={styles.muted}>Este alerta não existe ou o link está incompleto.</p>
      </section>
    </main>
  );
}
