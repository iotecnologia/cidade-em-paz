import styles from './home.module.css';

// Página inicial mínima: o site existe para os links de Dossiê (/alerta/<id>).
export default function Home() {
  return (
    <main className={styles.main}>
      <h1 className={styles.title}>Cidade em Paz</h1>
      <p className={styles.text}>
        Denúncia coletiva e sigilosa de perturbação do sossego. Os moradores relatam pelo
        app, e cada região em alerta ganha um Dossiê com o que fazer: ligar para a polícia e
        compartilhar.
      </p>
    </main>
  );
}
