// Precarga de la imagen de laboratorio del navegador (NODE_OPTIONS=--import). Solo confía en el fixture de laboratorio.
import { chromium } from "playwright";
import { trustFixtureCertificate } from "./lab-fixture-trust.mjs";

trustFixtureCertificate(chromium);
