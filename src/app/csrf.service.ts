import { Injectable } from '@angular/core';
import { HttpBackend, HttpClient } from '@angular/common/http';
import { Observable, of, tap, map, shareReplay, catchError } from 'rxjs';
import { environment } from '../environments/environment';

@Injectable({
  providedIn: 'root',
})
export class CsrfService {
  private token: string | null = null;
  private inflight$: Observable<string | null> | null = null;
  private readonly rawHttp: HttpClient;

  constructor(httpBackend: HttpBackend) {
    // HttpBackend evita ciclos infinitos con el interceptor CSRF
    this.rawHttp = new HttpClient(httpBackend);
  }

  getToken(): string | null {
    if (this.token) {
      return this.token;
    }
    const match = document.cookie.match(/(?:^|;\s*)XSRF-TOKEN=([^;]+)/);
    if (match?.[1]) {
      this.token = decodeURIComponent(match[1]);
      return this.token;
    }
    return null;
  }

  ensureToken(): Observable<string | null> {
    const existing = this.getToken();
    if (existing) {
      return of(existing);
    }

    if (!this.inflight$) {
      this.inflight$ = this.rawHttp
        .get<{ csrfToken?: string }>(`${environment.apiUrl}/apirecbdt/csrf-token`, {
          withCredentials: true,
        })
        .pipe(
          map((res) => res?.csrfToken ?? null),
          tap((token) => {
            this.token = token;
            this.inflight$ = null;
          }),
          catchError(() => {
            this.inflight$ = null;
            return of(null);
          }),
          shareReplay(1)
        );
    }

    return this.inflight$;
  }

  clearToken(): void {
    this.token = null;
  }
}
