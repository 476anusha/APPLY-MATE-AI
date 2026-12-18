import { toast as baseToast } from '@/components/ui/use-toast'

const toast = {
  success: (message: string) => baseToast({ title: message, variant: 'success' }),
  error: (message: string) => baseToast({ title: message, variant: 'destructive' }),
  info: (message: string) => baseToast({ title: message, variant: 'default' }),
}

export default toast
