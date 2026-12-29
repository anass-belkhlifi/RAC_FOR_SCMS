export const logos = {
  SRM: '/organismes/srm.png',
  ONCF: '/organismes/oncf.svg',
  CNSS: '/organismes/cnss.png',
} as const

export type AgencyName = keyof typeof logos

export function selectedAgency(name?: string): AgencyName | null {
  return name === 'SRM' || name === 'ONCF' || name === 'CNSS' ? name : null
}
