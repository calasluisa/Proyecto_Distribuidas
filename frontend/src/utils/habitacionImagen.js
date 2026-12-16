import doble01 from '../assets/habitaciones/doble/doble_01.jpg';
import doble02 from '../assets/habitaciones/doble/doble_02.jpg';
import doble03 from '../assets/habitaciones/doble/doble_03.jpg';
import individual01 from '../assets/habitaciones/individual/individual_01.jpg';
import individual02 from '../assets/habitaciones/individual/individual_02.jpg';
import individual03 from '../assets/habitaciones/individual/individual_03.jpg';
import matrimonial01 from '../assets/habitaciones/matrimonial/matrimonial_01.jpg';
import matrimonial02 from '../assets/habitaciones/matrimonial/matrimonial_02.jpg';
import matrimonial03 from '../assets/habitaciones/matrimonial/matrimonial_03.jpg';
import suite01 from '../assets/habitaciones/suite/suite_01.jpg';
import suite02 from '../assets/habitaciones/suite/suite_02.jpg';
import suite03 from '../assets/habitaciones/suite/suite_03.jpg';

const IMAGENES_TIPO = {
  doble: [doble01, doble02, doble03],
  individual: [individual01, individual02, individual03],
  matrimonial: [matrimonial01, matrimonial02, matrimonial03],
  suite: [suite01, suite02, suite03],
};

export function imagenesHabitacion(tipo) {
  const clave = String(tipo || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return IMAGENES_TIPO[clave] || IMAGENES_TIPO.individual;
}
