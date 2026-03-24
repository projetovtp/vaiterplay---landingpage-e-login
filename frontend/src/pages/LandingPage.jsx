import React from "react";
import Header from "../components/landing/Header";
import Hero from "../components/landing/Hero";
import Problem from "../components/landing/Problem";
import HowItWorks from "../components/landing/HowItWorks";
import Features from "../components/landing/Features";
import Benefits from "../components/landing/Benefits";
import Pricing from "../components/landing/Pricing";
import TargetAudience from "../components/landing/TargetAudience";
import FAQ from "../components/landing/FAQ";
import ContactForm from "../components/landing/ContactForm";
import Footer from "../components/landing/Footer";

const LandingPage = () => {
  return (
    <div className="min-h-screen">
      <Header />
      <main>
        <Hero />
        <Problem />
        <HowItWorks />
        <Features />
        <Benefits />
        <Pricing />
        <TargetAudience />
        <FAQ />
        <ContactForm />
      </main>
      <Footer />
    </div>
  );
};

export default LandingPage;