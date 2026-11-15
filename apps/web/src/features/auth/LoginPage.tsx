import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { loginSchema, type LoginInput } from '@gm/shared';
import { ApiError } from '../../api/client.js';
import { useAuth } from '../../auth/useAuth.js';
import { Button } from '../../components/ui/Button.js';
import { Input } from '../../components/ui/Input.js';
import { errorMessage } from '../../i18n/errors.js';
import { safeRedirect } from '../../lib/navigation.js';

export function LoginPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { signIn } = useAuth();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({ resolver: zodResolver(loginSchema) });

  return (
    <div className="mx-auto max-w-[400px] py-12">
      <h1 className="mb-6 text-2xl font-bold">{t('auth.loginTitle')}</h1>
      <form
        className="space-y-4"
        onSubmit={handleSubmit(async (input) => {
          try {
            await signIn(input);
            navigate(safeRedirect(params.get('redirect')), { replace: true });
          } catch (e) {
            const code = e instanceof ApiError ? e.code : 'INTERNAL_ERROR';
            setError('root', { message: errorMessage(i18n.language, code) });
          }
        })}
      >
        <Input label={t('auth.email')} type="email" autoComplete="email" error={errors.email?.message} {...register('email')} />
        <Input
          label={t('auth.password')}
          type="password"
          autoComplete="current-password"
          error={errors.password?.message}
          {...register('password')}
        />
        {errors.root && (
          <p role="alert" className="text-sm text-danger">
            {errors.root.message}
          </p>
        )}
        <Button type="submit" className="w-full" loading={isSubmitting}>
          {t('auth.submitLogin')}
        </Button>
      </form>
      <p className="mt-4 text-center text-sm text-ink-2">
        <Link to="/register" className="text-brand">
          {t('auth.toRegister')}
        </Link>
      </p>
    </div>
  );
}
