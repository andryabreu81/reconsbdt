import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { switchMap } from 'rxjs';
import { environment } from '../environments/environment';
import { CsrfService } from './csrf.service';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export const csrfInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith(environment.apiUrl)) {
    return next(req);
  }

  const reqWithCreds = req.clone({ withCredentials: true });

  if (SAFE_METHODS.has(req.method.toUpperCase())) {
    return next(reqWithCreds);
  }

  const csrfService = inject(CsrfService);
  return csrfService.ensureToken().pipe(
    switchMap((token) => {
      if (!token) {
        return next(reqWithCreds);
      }
      return next(
        reqWithCreds.clone({
          setHeaders: {
            'X-XSRF-TOKEN': token,
          },
        })
      );
    })
  );
};
