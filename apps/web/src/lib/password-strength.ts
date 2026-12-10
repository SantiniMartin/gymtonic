/** Mismos límites que `AUTH_CONFIG` de la API. */
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

export interface PasswordRule {
  id: 'length' | 'uppercase' | 'number';
  label: string;
  met: boolean;
}

export type PasswordLevel = 'empty' | 'weak' | 'medium' | 'strong';

export interface PasswordStrength {
  rules: PasswordRule[];
  metCount: number;
  level: PasswordLevel;
  label: string;
  /** Cumple todos los requisitos y no supera el largo máximo. */
  isValid: boolean;
}

const LEVEL_LABEL: Record<PasswordLevel, string> = {
  empty: 'Sin completar',
  weak: 'Débil',
  medium: 'Media',
  strong: 'Fuerte',
};

/**
 * Requisitos del medidor de Figma 03: mínimo 8 caracteres, 1 mayúscula y 1 número.
 * La API solo exige el largo mínimo; el frontend pide los tres para guiar una clave segura.
 */
export function evaluatePassword(password: string): PasswordStrength {
  const rules: PasswordRule[] = [
    {
      id: 'length',
      label: `Mínimo ${PASSWORD_MIN_LENGTH} caracteres`,
      met: password.length >= PASSWORD_MIN_LENGTH,
    },
    { id: 'uppercase', label: '1 mayúscula', met: /\p{Lu}/u.test(password) },
    { id: 'number', label: '1 número', met: /\d/.test(password) },
  ];
  const metCount = rules.filter((rule) => rule.met).length;
  const level: PasswordLevel =
    password.length === 0
      ? 'empty'
      : metCount === rules.length
        ? 'strong'
        : metCount === 2
          ? 'medium'
          : 'weak';

  return {
    rules,
    metCount,
    level,
    label: LEVEL_LABEL[level],
    isValid: metCount === rules.length && password.length <= PASSWORD_MAX_LENGTH,
  };
}
