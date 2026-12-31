import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/anek-latin/wdth.css';
import { gsap } from 'gsap';
import { useGSAP } from '@gsap/react';
import { SampleSite } from './screens/SampleSite';
import { Gate } from './screens/Gate';
import './styles.css';

gsap.registerPlugin(useGSAP);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {__SAMPLE_SITE__ ? <SampleSite /> : <Gate />}
  </StrictMode>
);
