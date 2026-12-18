# Guía de Hardening del Servidor (Nginx, Puertos, Actuator, SCA y SBOM)

## 1. Aplicar VirtualHosts Nginx endurecidos

1. En `/etc/nginx/nginx.conf`, dentro del bloque `http {}`, asegurarse de tener:
   ```nginx
   server_tokens off;
   ```
2. Copiar los archivos generados:
   - `deploy/nginx/reconsideracionesdev.bdt.com.ve.conf` -> `/etc/nginx/sites-available/reconsideracionesdev.bdt.com.ve`
   - `deploy/nginx/apireconsdev.bdt.com.ve.conf` -> `/etc/nginx/sites-available/apireconsdev.bdt.com.ve`
3. Validar y recargar:
   ```bash
   sudo nginx -t && sudo systemctl reload nginx
   ```

---

## 2. Cerrar / aislar puertos expuestos (5432, 3000, 8080, 8089)

Primero identificar qué proceso escucha en cada puerto:
```bash
sudo ss -tulpn | grep -E ':(5432|3000|3008|8080|8089)\b'
```

### A. Puerto 5432 (PostgreSQL)
1. Editar `/etc/postgresql/*/main/postgresql.conf`:
   ```ini
   listen_addresses = 'localhost'
   ```
2. Revisar `/etc/postgresql/*/main/pg_hba.conf` para permitir solo `127.0.0.1/32` y `::1/128` con `scram-sha-256` (no `trust` ni `0.0.0.0/0`).
3. Reiniciar PostgreSQL:
   ```bash
   sudo systemctl restart postgresql
   ```

### B. Puerto 3000 (API Node.js `apirecbdt`)
- Ya configurado en `src/config.js` con `HOST=127.0.0.1` por defecto.
- Verificar en `/var/www/html/apirecbdt_local/.env` que estén configuradas `HOST=127.0.0.1`, `PORT=3000` y `NODE_ENV=production` (ver `.env.example`).

### C. Puertos 8080 y 8089 (servicios externos a este repo, ej. Spring Boot / Java)
- Hacer bind a loopback en cada aplicación (`server.address=127.0.0.1` en `application.properties`) o restringirlos a la red interna.

### D. Firewall (UFW)
Permitir únicamente SSH (22), HTTP (80) y HTTPS (443), bloqueando el acceso externo a 5432, 3000, 8080 y 8089:
```bash
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow 22/tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw deny 5432/tcp
sudo ufw deny 3000/tcp
sudo ufw deny 8080/tcp
sudo ufw deny 8089/tcp
sudo ufw enable
sudo ufw status verbose
```

---

## 3. Deshabilitar Spring Boot Actuator público

Los puertos 8080/8089 con Actuator no forman parte del proyecto Angular/Node. En el proyecto Spring Boot correspondiente:

1. En `application.properties` (o equivalente en `application.yml`):
   ```properties
   # Exponer Actuator solo en loopback y en un puerto de gestión interno (o deshabilitarlo)
   management.server.address=127.0.0.1
   management.endpoints.web.exposure.include=health
   management.endpoints.web.exposure.exclude=*
   management.endpoint.health.show-details=never
   ```
2. En cualquier VirtualHost de Nginx que haga proxy hacia 8080/8089, bloquear `/actuator`:
   ```nginx
   location ^~ /actuator {
       deny all;
       return 404;
   }
   ```

---

## 4. Remediación SCA y generación de SBOM

### Backend (`/var/www/html/apirecbdt_local`)
Las 2 vulnerabilidades High ya fueron corregidas con `npm audit fix`. Las 2 moderadas restantes provienen de `pm2` listado en `dependencies` (debe instalarse globalmente en el servidor, no como dependencia del proyecto):
```bash
sudo chown -R $USER:$USER /var/www/html/apirecbdt_local/node_modules
cd /var/www/html/apirecbdt_local
npm uninstall pm2
npm run security:audit
npm run security:sbom
```

### Frontend (`/var/www/html/reconsbdt_local`)
Las dependencias de producción con alertas críticas/altas detectadas son `jspdf` / `jspdf-autotable`, `dompurify` y `@angular/*` 19.2.0. Para corregirlas y regenerar `dist/`:
```bash
sudo chown -R $USER:$USER /var/www/html/reconsbdt_local/node_modules /var/www/html/reconsbdt_local/dist
cd /var/www/html/reconsbdt_local
npm update @angular/common @angular/compiler @angular/core @angular/forms @angular/platform-browser @angular/platform-browser-dynamic @angular/router
npm install jspdf@latest jspdf-autotable@latest
npm audit fix
npm run security:audit
npm run security:sbom
npm run build
```

Ambos comandos `npm run security:sbom` generan `sbom.cdx.json` (estándar CycloneDX) listo para auditoría o carga en Dependency-Track.
