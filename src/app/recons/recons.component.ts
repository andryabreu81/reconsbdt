import { Component, Directive, HostListener, Input, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { DatePipe } from '@angular/common';
import Swal from 'sweetalert2';
import { RecaptchaComponent, RecaptchaModule } from 'ng-recaptcha';
import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';
import { environment } from '../../environments/environment';
import { CsrfService } from '../csrf.service';

interface TipoReclamo {
  claim_type_id: number;
  claim_type_name: string;
}

interface TipoProducto {
  product_claim_type_id: number;
  product_claim_name: string;
}

interface ReconsByCedula {
  tipo_reclamo: string;
  tipo_producto: string;
  nombre_cliente: string;
  cedula: string;
  rif: string;
}

@Directive({
  selector: '[appInputFilter]',
  standalone: true,
})
export class InputFilterDirective {
  @Input('appInputFilter') filterType: string = 'alphanumeric';

  private regexMap: Record<string, RegExp> = {
    numeric: /^[0-9]*$/,
    alphanumeric: /^[a-zA-Z0-9-]*$/,
    text: /^[a-zA-ZáéíóúÁÉÍÓÚñÑüÜ., -]*$/,
    email: /^[a-zA-Z0-9@._-]*$/,
  };

  @HostListener('keypress', ['$event'])
  onKeyPress(event: KeyboardEvent) {
    const pattern = this.regexMap[this.filterType];
    if (pattern && !pattern.test(event.key)) {
      event.preventDefault();
    }
  }

  @HostListener('paste', ['$event'])
  onPaste(event: ClipboardEvent) {
    const pastedText = event.clipboardData?.getData('text') || '';
    const pattern = this.regexMap[this.filterType];
    if (pattern && !pattern.test(pastedText)) {
      event.preventDefault();
    }
  }
}

@Component({
  selector: 'app-recons',
  standalone: true,
  imports: [FormsModule, DatePipe, RecaptchaModule, InputFilterDirective],
  templateUrl: './recons.component.html',
  styleUrl: './recons.component.css',
})
export class ReconsComponent {
  title = 'Reconsideraciones BDT';
  logoBDT: string = 'images/logo_bdt2.png';

  captchaToken: string | null = null;
  private receiptToken: string | null = null;
  today: string = new Date().toISOString().split('T')[0];

  @ViewChild(RecaptchaComponent) recaptchaRef?: RecaptchaComponent;

  registroExitoso = false;
  enviando = false;
  getReconsResponse = false;
  openReclamoIndex: number | null = 0;
  fechaActual = new Date();

  datosPersonales = {
    nombre_completo: '',
    cedula: '',
    rif: '',
    tlf: '',
    email: '',
    direccion: '',
  };

  reclamos: {
    fecha_reclamo: string;
    num_reclamo: string;
    tipo_reclamo: number;
    tipo_producto: number;
    num_referencia: string;
    monto: string;
    num_tarjeta: string;
    num_cuenta: string;
    descripcion: string;
  }[] = [
    {
      fecha_reclamo: '',
      num_reclamo: '',
      tipo_reclamo: 0,
      tipo_producto: 0,
      num_referencia: '',
      monto: '',
      num_tarjeta: '',
      num_cuenta: '',
      descripcion: '',
    },
  ];

  tiposReclamos: Record<number, string> = {
    3: 'TRANSACCION DUPLICADA',
    4: 'TRANSACCION NO APLICADA',
    5: 'TRANSACCION FALLIDA',
    6: 'TRANSACCION NO DISPENSADA',
    7: 'MONTO RETENIDO',
    8: 'COBRO DE COMISIONES',
    9: 'COBRO DE INTERESES',
    10: 'DOMICILIACIONES',
    11: 'TRANSFERENCIA NO RECONOCIDA',
    12: 'DEBITO NO RECONOCIDO',
    13: 'ROBO',
    14: 'HURTO DE CHEQUE',
    15: 'PRESUNTA ESTAFA',
    16: 'CAMBIAZO',
    17: 'USURPACION DE IDENTIDAD',
  };

  tiposProductos: Record<number, string> = {
    2: 'BANCA EN LINEA',
    3: 'PUNTO DE VENTA',
    4: 'PAGO MOVIL',
    5: 'CAJERO AUTOMATICO',
  };

  tiposReclamo: TipoReclamo[] = [];
  tiposProducto: TipoProducto[] = [];
  reconsByCedula: ReconsByCedula[] = [];

  cedula: string = '';
  rif: string = '';
  tipo_reclamo: string = '';
  tipo_producto: string = '';
  observacion: string = '';
  email: string = '';
  fecha_reclamo: string = '';
  numero_reclamo: string = '';
  monto_reclamo: string = '';
  n_card: string = '';
  n_cuenta: string = '';
  nombre_cliente: string = '';
  phone: string = '';
  direccion: string = '';
  num_referencia: string = '';

  private readonly server = environment.apiUrl;
  private readonly apiRegistrar = `${this.server}/apirecbdt/registrar`;
  private readonly apiTipoReclamos = `${this.server}/apirecbdt/tipo_reclamos`;
  private readonly apiTipoProductos = `${this.server}/apirecbdt/tipo_productos`;
  private readonly apiReconsByCedula = `${this.server}/apirecbdt/getReconsByCedula`;

  constructor(
    private readonly http: HttpClient,
    private readonly csrfService: CsrfService
  ) {
    // Inicializar cookie/token CSRF al cargar el formulario
    this.csrfService.ensureToken().subscribe();

    this.http.get<{ datos: TipoReclamo[] }>(this.apiTipoReclamos).subscribe({
      next: (respuesta) => {
        this.tiposReclamo = respuesta.datos || [];
      },
      error: () => {
        this.showToast('error', 'No se pudieron cargar los tipos de reclamos.');
      },
    });

    this.http.get<{ datos: TipoProducto[] }>(this.apiTipoProductos).subscribe({
      next: (respuesta) => {
        this.tiposProducto = respuesta.datos || [];
      },
      error: () => {
        this.showToast('error', 'No se pudieron cargar los tipos de productos.');
      },
    });
  }

  resolved(token: string | null): void {
    this.captchaToken = token;
  }

  onCaptchaResolved(token: string): void {
    this.captchaToken = token;
  }

  private showToast(
    icon: 'error' | 'warning' | 'success' | 'info',
    title: string,
    timer = 3000
  ): void {
    const Toast = Swal.mixin({
      toast: true,
      position: 'top-end',
      showConfirmButton: false,
      timer,
      timerProgressBar: true,
      didOpen: (toast) => {
        toast.onmouseenter = Swal.stopTimer;
        toast.onmouseleave = Swal.resumeTimer;
      },
    });
    Toast.fire({ icon, title });
  }

  private cleanText(text: string): string {
    return (text || '').trim();
  }

  onSubmit(): void {
    if (this.enviando || this.registroExitoso) {
      return;
    }

    // 1. Validaciones de datos personales
    if (!this.validateCedula()) return;
    if (!this.validateNombreCliente()) return;
    if (!this.validateRif()) return;
    if (!this.validateEmail()) return;
    if (!this.validatePhone()) return;
    if (!this.validateDireccion()) return;

    // 2. Normalizar espacios
    this.datosPersonales.nombre_completo = this.cleanText(this.datosPersonales.nombre_completo);
    this.datosPersonales.cedula = this.cleanText(this.datosPersonales.cedula);
    this.datosPersonales.rif = this.cleanText(this.datosPersonales.rif);
    this.datosPersonales.tlf = this.cleanText(this.datosPersonales.tlf);
    this.datosPersonales.email = this.cleanText(this.datosPersonales.email);
    this.datosPersonales.direccion = this.cleanText(this.datosPersonales.direccion);

    for (let i = 0; i < this.reclamos.length; i++) {
      this.reclamos[i].num_reclamo = this.cleanText(this.reclamos[i].num_reclamo);
      this.reclamos[i].num_referencia = this.cleanText(this.reclamos[i].num_referencia);
      this.reclamos[i].monto = this.cleanText(this.reclamos[i].monto);
      this.reclamos[i].num_tarjeta = this.cleanText(this.reclamos[i].num_tarjeta);
      this.reclamos[i].num_cuenta = this.cleanText(this.reclamos[i].num_cuenta);
      this.reclamos[i].descripcion = this.cleanText(this.reclamos[i].descripcion);

      if (
        !this.validateFechaReclamo(i) ||
        !this.validateTipoReclamo(i) ||
        !this.validateNumReclamo(i) ||
        !this.validateNumTarjeta(i) ||
        !this.validateNumCuenta(i) ||
        !this.validateDescripcion(i)
      ) {
        return;
      }
      if (!this.reclamos[i].tipo_producto) {
        this.validateTipoProducto(i);
        return;
      }
    }

    const reclamosValidos = this.reclamos.filter(
      (r) =>
        r.fecha_reclamo &&
        r.num_reclamo &&
        r.tipo_reclamo &&
        r.tipo_producto &&
        r.descripcion
    );

    if (reclamosValidos.length === 0) {
      Swal.fire('Aviso', 'Debe completar al menos un reclamo.', 'warning');
      return;
    }

    // 3. Validación del CAPTCHA
    if (!this.captchaToken) {
      Swal.fire(
        'Aviso',
        'Por favor, marque la casilla "No soy un robot".',
        'warning'
      );
      return;
    }

    this.enviarFormularioAlBackend(this.captchaToken, reclamosValidos);
  }

  private enviarFormularioAlBackend(token: string, reclamosValidos: typeof this.reclamos): void {
    this.enviando = true;

    const payload = {
      ...this.datosPersonales,
      reclamos: reclamosValidos,
      captchaToken: token,
    };

    this.http
      .post<{ estatus: string; mensaje?: string; receiptToken?: string }>(
        this.apiRegistrar,
        payload
      )
      .subscribe({
        next: (respuesta) => {
          this.enviando = false;
          if (respuesta.estatus === '200') {
            this.registroExitoso = true;
            this.receiptToken = respuesta.receiptToken || null;
            Swal.fire({
              title: 'Registro exitoso!',
              text: `Se han registrado ${reclamosValidos.length} reconsideración(es) con éxito.`,
              icon: 'success',
            });
            this.getCedula();
          } else {
            Swal.fire('Aviso', respuesta.mensaje || 'Error inesperado', 'warning');
          }
        },
        error: (response) => {
          this.enviando = false;
          this.captchaToken = null;
          this.recaptchaRef?.reset();
          this.manejarErrorEnvio(response);
        },
      });
  }

  private manejarErrorEnvio(response: any): void {
    const codigo = response?.status;
    const backendMessage = response?.error?.mensaje;
    const detalles: { campo?: string; mensaje?: string }[] | undefined =
      response?.error?.detalles;

    if (codigo === 403) {
      this.csrfService.clearToken();
      this.csrfService.ensureToken().subscribe();
    }

    let mensaje400 =
      backendMessage ||
      'Verifique los datos ingresados o si ya realizó una reconsideración a este reclamo.';

    if (Array.isArray(detalles) && detalles.length > 0) {
      const lista = detalles
        .map((d) => (d.campo ? `${d.campo}: ${d.mensaje}` : d.mensaje))
        .filter(Boolean)
        .join('\n');
      if (lista) {
        mensaje400 = `${mensaje400}\n${lista}`;
      }
    }

    const mensajes: Record<number, string> = {
      400: mensaje400,
      403: backendMessage || 'Sesión de seguridad expirada. Por favor, intente enviar nuevamente.',
      404: 'La reconsideración no ha podido ser registrada.',
      429: 'Ha realizado demasiados intentos. Por favor, espere unos minutos antes de reintentar.',
      500: 'El servidor no responde. Intente más tarde.',
    };

    const isWarning = codigo === 400 || codigo === 429;
    Swal.fire(
      isWarning ? 'Aviso!' : 'Error!',
      mensajes[codigo] || 'Incidencia en el registro. Intente nuevamente.',
      isWarning ? 'warning' : 'error'
    );
  }

  toggleReclamo(index: number): void {
    this.openReclamoIndex = this.openReclamoIndex === index ? null : index;
  }

  agregarReclamo(): void {
    if (this.reclamos.length >= 20) {
      this.showToast('warning', 'El máximo permitido es de 20 reclamos por solicitud.');
      return;
    }
    this.reclamos.push({
      fecha_reclamo: '',
      num_reclamo: '',
      tipo_reclamo: 0,
      tipo_producto: 0,
      num_referencia: '',
      monto: '',
      num_tarjeta: '',
      num_cuenta: '',
      descripcion: '',
    });
    this.openReclamoIndex = this.reclamos.length - 1;
  }

  eliminarReclamo(index: number): void {
    if (this.reclamos.length > 1) {
      this.reclamos.splice(index, 1);
      if (this.openReclamoIndex === index) {
        this.openReclamoIndex = Math.max(0, index - 1);
      } else if (this.openReclamoIndex !== null && this.openReclamoIndex > index) {
        this.openReclamoIndex -= 1;
      }
    }
  }

  limpiarFormulario(): void {
    this.reclamos = [
      {
        fecha_reclamo: '',
        num_reclamo: '',
        tipo_reclamo: 0,
        tipo_producto: 0,
        num_referencia: '',
        monto: '',
        num_tarjeta: '',
        num_cuenta: '',
        descripcion: '',
      },
    ];
    this.datosPersonales = {
      nombre_completo: '',
      cedula: '',
      rif: '',
      tlf: '',
      email: '',
      direccion: '',
    };
    this.registroExitoso = false;
    this.enviando = false;
    this.getReconsResponse = false;
    this.openReclamoIndex = 0;
    this.captchaToken = null;
    this.receiptToken = null;
    this.recaptchaRef?.reset();
  }

  maskCard(raw: string): string {
    const digits = (raw || '').replace(/\D/g, '');
    if (!digits) return '';
    if (digits.length <= 10) return '*'.repeat(Math.max(0, digits.length - 4)) + digits.slice(-4);
    return `${digits.slice(0, 6)}${'*'.repeat(digits.length - 10)}${digits.slice(-4)}`;
  }

  maskAccount(raw: string): string {
    const digits = (raw || '').replace(/\D/g, '');
    if (!digits) return '';
    if (digits.length <= 4) return '*'.repeat(digits.length);
    return `${'*'.repeat(digits.length - 4)}${digits.slice(-4)}`;
  }

  getCedula(): void {
    const cedulaValor = this.cleanText(this.datosPersonales.cedula);
    if (!/^\d{6,10}$/.test(cedulaValor)) {
      this.showToast('error', 'Número de cédula inválido.');
      return;
    }

    if (!this.receiptToken) {
      this.showToast('error', 'Sesión de constancia no disponible o expirada.');
      return;
    }

    this.http
      .post<{ datos: any[] }>(this.apiReconsByCedula, {
        cedula: cedulaValor,
        receiptToken: this.receiptToken,
      })
      .subscribe({
        next: (respuesta) => {
          const datos = respuesta.datos?.[0];
          if (!datos) return;

          this.getReconsResponse = true;
          this.cedula = datos.customer_identification_id ?? datos.cedula ?? '';
          this.rif = datos.customer_rif_id ?? datos.rif ?? '';
          this.tipo_reclamo = datos.claim_type_name ?? datos.tipo_reclamo ?? '';
          this.tipo_producto = datos.product_claim_name ?? datos.tipo_producto ?? '';
          this.observacion = datos.reconsideration_claim_observation ?? datos.observacion ?? '';
          this.email = datos.customer_claim_mail ?? datos.email ?? '';
          this.fecha_reclamo = datos.reconsideration_claim_date ?? datos.fecha_reclamo ?? '';
          this.numero_reclamo = datos.reconsideration_claim_number ?? datos.numero_reclamo ?? '';
          this.monto_reclamo = datos.reconsideration_claim_amount ?? datos.monto_reclamo ?? '';
          this.n_card = datos.reconsideration_claim_card_number ?? datos.n_card ?? '';
          this.n_cuenta = datos.reconsideration_claim_account ?? datos.n_cuenta ?? '';
          this.nombre_cliente = datos.customer_name ?? datos.nombre_cliente ?? '';
          this.phone = datos.customer_claim_phone ?? datos.phone ?? '';
          this.direccion = datos.customer_address ?? datos.direccion ?? '';
          this.num_referencia = datos.reconsideration_claim_reference_number ?? datos.num_referencia ?? '';

          this.generarPDFDesdeHTML();
        },
        error: () => {
          this.showToast('error', 'No se pudo consultar la reconsideración para generar el PDF.');
        },
      });
  }

  generarPDFDesdeHTML(): void {
    const element = document.getElementById('pdf-preview');
    if (!element) return;

    const originalDisplay = element.style.display;
    element.style.display = 'block';

    setTimeout(() => {
      html2canvas(element, {
        scale: 2,
        useCORS: true,
        logging: false,
        allowTaint: true,
      })
        .then((canvas) => {
          element.style.display = originalDisplay;

          const imgData = canvas.toDataURL('image/jpeg', 0.95);
          const imgWidth = 210;
          const pageHeight = 297;
          const imgHeight = (canvas.height * imgWidth) / canvas.width;
          let heightLeft = imgHeight;
          let position = 0;

          const pdf = new jsPDF('p', 'mm', 'a4');
          pdf.addImage(imgData, 'JPEG', 0, position, imgWidth, imgHeight);
          heightLeft -= pageHeight;

          while (heightLeft >= 0) {
            position = heightLeft - imgHeight;
            pdf.addPage();
            pdf.addImage(imgData, 'JPEG', 0, position, imgWidth, imgHeight);
            heightLeft -= pageHeight;
          }
          pdf.save('Solicitud_Reconsideracion_Reclamo.pdf');
        })
        .catch(() => {
          element.style.display = originalDisplay;
          Swal.fire('Error', 'Error al generar el PDF.', 'error');
        });
    }, 100);
  }

  validateCedula(): boolean {
    const cedula = this.cleanText(this.datosPersonales.cedula);
    if (!/^\d{6,10}$/.test(cedula)) {
      this.showToast('error', 'Debe indicar un número de cédula válido (6 a 10 dígitos).');
      return false;
    }
    return true;
  }

  validateNombreCliente(): boolean {
    const nombre = this.cleanText(this.datosPersonales.nombre_completo);
    if (nombre.length < 3) {
      this.showToast('error', 'Debe indicar el nombre completo del cliente.');
      return false;
    }
    return true;
  }

  validateRif(): boolean {
    const rif = this.cleanText(this.datosPersonales.rif);
    if (!/^[VEJGPvejgp]?[-]?\d{6,10}([-]?\d)?$/.test(rif)) {
      this.showToast('error', 'Debe indicar un número de RIF válido.');
      return false;
    }
    return true;
  }

  validateEmail(): boolean {
    const email = this.cleanText(this.datosPersonales.email);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      this.showToast('error', 'Debe indicar un correo electrónico válido.');
      return false;
    }
    return true;
  }

  validatePhone(): boolean {
    const telefono = this.cleanText(this.datosPersonales.tlf);
    if (!/^\d{10,15}$/.test(telefono)) {
      this.showToast('error', 'Debe indicar un número de teléfono válido (10 a 15 dígitos).');
      return false;
    }
    return true;
  }

  validateDireccion(): boolean {
    const direccion = this.cleanText(this.datosPersonales.direccion);
    if (direccion.length < 5) {
      this.showToast('error', 'Debe indicar una dirección de habitación válida.');
      return false;
    }
    return true;
  }

  validateFechaReclamo(index = 0): boolean {
    const reclamo = this.reclamos[index];
    if (!reclamo) return false;

    if (!reclamo.fecha_reclamo || reclamo.fecha_reclamo.trim() === '') {
      this.showToast('error', `Reclamo ${index + 1}: debe seleccionar la fecha del reclamo.`);
      return false;
    }

    const fechaSeleccionada = new Date(`${reclamo.fecha_reclamo}T00:00:00`);
    const hoy = new Date();
    hoy.setHours(23, 59, 59, 999);

    if (fechaSeleccionada > hoy) {
      reclamo.fecha_reclamo = this.today;
      this.showToast('warning', `Reclamo ${index + 1}: la fecha no puede ser futura.`);
      return false;
    }
    return true;
  }

  validateNumReclamo(index = 0): boolean {
    const numReclamo = this.cleanText(this.reclamos[index]?.num_reclamo || '');
    if (!numReclamo) {
      this.showToast('error', `Reclamo ${index + 1}: debe indicar el número del reclamo.`);
      return false;
    }
    return true;
  }

  validateTipoProducto(indexActual: number): void {
    const tipoProducto = this.reclamos[indexActual]?.tipo_producto;

    if (!tipoProducto || tipoProducto.toString().trim() === '') {
      this.showToast('error', `Reclamo ${indexActual + 1}: debe seleccionar el tipo de producto.`);
      return;
    }

    const esDuplicado = this.reclamos.some(
      (reclamo, idx) => idx !== indexActual && reclamo.tipo_producto === tipoProducto
    );

    if (esDuplicado) {
      this.showToast(
        'warning',
        'Este tipo de producto ya fue seleccionado en otro reclamo.',
        4000
      );
      this.reclamos[indexActual].tipo_producto = 0;
    }
  }

  tieneProductosDuplicados(): boolean {
    const productos = this.reclamos.map((r) => r.tipo_producto).filter((p) => p);
    return new Set(productos).size !== productos.length;
  }

  validateTipoReclamo(index = 0): boolean {
    const tipoReclamo = this.reclamos[index]?.tipo_reclamo;
    if (!tipoReclamo || tipoReclamo.toString().trim() === '') {
      this.showToast('error', `Reclamo ${index + 1}: debe seleccionar el tipo de reclamo.`);
      return false;
    }
    return true;
  }

  validateNumReferencia(index = 0): void {
    const numReferencia = this.cleanText(this.reclamos[index]?.num_referencia || '');
    if (!numReferencia) {
      this.showToast('error', `Reclamo ${index + 1}: debe indicar el número de referencia.`);
    }
  }

  validateMonto(index = 0): void {
    const monto = this.cleanText(this.reclamos[index]?.monto || '');
    if (!monto) {
      this.showToast('error', `Reclamo ${index + 1}: debe indicar el monto del reclamo.`);
    }
  }

  validateNumTarjeta(index = 0): boolean {
    const numTarjeta = this.cleanText(this.reclamos[index]?.num_tarjeta || '');
    if (numTarjeta && !/^\d{19}$/.test(numTarjeta)) {
      this.showToast('error', `Reclamo ${index + 1}: el número de tarjeta debe tener 19 dígitos.`);
      return false;
    }
    return true;
  }

  validateNumCuenta(index = 0): boolean {
    const numCuenta = this.cleanText(this.reclamos[index]?.num_cuenta || '');
    if (numCuenta && !/^\d{20}$/.test(numCuenta)) {
      this.showToast('error', `Reclamo ${index + 1}: el número de cuenta debe tener 20 dígitos.`);
      return false;
    }
    return true;
  }

  validateDescripcion(index = 0): boolean {
    const descripcion = this.cleanText(this.reclamos[index]?.descripcion || '');
    if (descripcion.length < 5) {
      this.showToast(
        'error',
        `Reclamo ${index + 1}: debe indicar una descripción clara de los hechos (mínimo 5 caracteres).`
      );
      return false;
    }
    return true;
  }
}
