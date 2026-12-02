import extract from '../../../../assets/data/hospitals.json';
import type { Hospital } from '../domain/hospitals';

export const hospitals = extract.hospitals as Hospital[];
export const hospitalExtract = extract;
