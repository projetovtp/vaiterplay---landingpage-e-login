import React from 'react';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '../ui/accordion';
import { faqData } from '../../mock/landingMock';
import styles from './FAQ.module.css';

const FAQ = () => {
  return (
    <section id="faq" className={styles.section}>
  <div className={styles.container}>
    <div className={styles.inner}>
      <div className={styles.header}>
        <h2 className={styles.title}>
          Dúvidas comuns
        </h2>
        <p className={styles.subtitle}>
          Respostas rápidas para as perguntas mais frequentes
        </p>
      </div>

      <Accordion type="single" collapsible className={styles.accordionRoot}>
  {faqData.map((faq) => (
    <AccordionItem
      key={faq.id}
      value={`item-${faq.id}`}
      className={styles.item}
    >
      <AccordionTrigger className={styles.itemTrigger}>
        {faq.question}
      </AccordionTrigger>
      <AccordionContent className={styles.itemContent}>
        {faq.answer}
      </AccordionContent>
    </AccordionItem>
  ))}
</Accordion>
        </div>
      </div>
    </section>
  );
};

export default FAQ;
