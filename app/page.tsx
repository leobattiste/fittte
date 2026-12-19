import type { Metadata } from "next";
import { Landing } from "@/components/landing";

export const metadata: Metadata = {
  title: "fittte | Work out with a fitness partner",
  description: "Book a fitness partner: strength, cardio, yoga, sports, dance, combat, outdoor, recovery and adaptive training, always in person. Join the launch list to hear when booking opens.",
};

export default function Home() { return <Landing />; }
