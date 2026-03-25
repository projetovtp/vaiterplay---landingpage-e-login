import { AlertCircle, Calendar, DollarSign, MessageSquare } from "lucide-react";
import { scrollToSectionById } from "../../utils/scroll";
import styles from "./Problem.module.css";

const Problem = () => {
  const problems = [
    {
      id: "resposta-atrasada",
      icon: MessageSquare,
      title: "O cliente chama e ninguém responde na hora",
      color: "#ff8219",
    },
    {
      id: "horario-duplicado",
      icon: Calendar,
      title: "Dois horários marcados pro mesmo horário",
      color: "#37648c",
    },
    {
      id: "pagamento-pendente",
      icon: DollarSign,
      title: "Pagamento pendente vira dor de cabeça",
      color: "#f5c800",
    },
    {
      id: "informacao-repetida",
      icon: AlertCircle,
      title: "Equipe perde tempo repetindo as mesmas informações",
      color: "#ff8219",
    },
  ];

  return (
    <section id="desafios" className={styles.section}>
      <div className={styles.container}>
        <div className={styles.intro}>
          <h2 className={styles.title}>
            Se você já teve mensagens acumuladas,{" "}
            <span className={styles.titleAccent}>você já perdeu reserva</span>.
          </h2>
          <p className={styles.lede}>
            Se você já lidou com mensagens acumuladas, erros de horário,
            dificuldade para controlar pagamentos ou tempo perdido respondendo
            sempre as mesmas perguntas, sabe como isso impacta a ocupação e o
            profissionalismo do seu espaço. Normalmente o problema não é "falta
            de organização" — é a falta de uma ferramenta pensada
            especificamente para quadras esportivas.
          </p>
        </div>

        <div className={styles.cardsGrid}>
          {problems.map((problem) => {
            const Icon = problem.icon;
            return (
              <div key={problem.id} className={styles.card}>
                <div className={styles.cardRow}>
                  <div
                    className={styles.iconWrap}
                    style={{ backgroundColor: `${problem.color}15` }}
                  >
                    <Icon
                      className={styles.icon}
                      style={{ color: problem.color }}
                    />
                  </div>
                  <div className={styles.cardBody}>
                    <h3 className={styles.cardTitle}>{problem.title}</h3>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* CTA Button */}
        <div className={styles.ctaWrap}>
          <button
            type="button"
            className={styles.ctaButton}
            onClick={() => scrollToSectionById("contato")}
          >
            Quero uma solução para isso
          </button>
          <p className={styles.ctaHint}>
            Veja como o VaiTerPlay resolve esses problemas
          </p>
        </div>
      </div>
    </section>
  );
};

export default Problem;
