export function authErrorMessage(error: { message?: string } | null, fallback: string): string {
  const message = error?.message?.toLowerCase() ?? '';

  if (message.includes('invalid login credentials')) return 'Email ou senha incorretos.';
  if (message.includes('owner setup already completed')) return 'A configuração inicial já foi concluída. Entre com o email do proprietário.';
  if (message.includes('already registered') || message.includes('already exists')) return 'Não foi possível concluir este cadastro.';
  if (message.includes('password')) return 'A senha informada não atende aos requisitos.';
  if (message.includes('rate limit')) return 'Aguarde alguns instantes antes de tentar novamente.';

  return fallback;
}
