import { useState, useCallback } from "react";
import { useToast } from "../hooks/use-toast"; // ajuste o path

const initialFormData = {
  nome: "",
  whatsapp: "",
  nomeQuadra: "",
  cidade: "",
};

export function useContactForm() {
  const { toast } = useToast();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formData, setFormData] = useState(initialFormData);

  const handleChange = useCallback((e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  }, []);

  const handleSubmit = useCallback(
    async (e) => {
      e.preventDefault();

      if (
        !formData.nome ||
        !formData.whatsapp ||
        !formData.nomeQuadra ||
        !formData.cidade
      ) {
        toast({
          title: "Campos obrigatórios",
          description: "Por favor, preencha todos os campos.",
          variant: "destructive",
        });
        return;
      }

      setIsSubmitting(true);
      try {
        await new Promise((r) => setTimeout(r, 600)); // simula latência
        toast({
          title: "Sucesso! 🎉",
          description: "Recebemos seus dados. Em breve entramos em contato pelo WhatsApp.",
        });
        setFormData({ ...initialFormData });
      } catch {
        toast({
          title: "Erro",
          description: "Algo deu errado. Tente novamente.",
          variant: "destructive",
        });
      } finally {
        setIsSubmitting(false);
      }
    },
    [formData, toast]
  );

  return { formData, isSubmitting, handleChange, handleSubmit };
}