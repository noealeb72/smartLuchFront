import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Swal from 'sweetalert2';
import { useAuth } from '../contexts/AuthContext';
import { useConfig } from '../contexts/ConfigContext';
import Logo from '../components/Logo';
import './Login.css';

const REMEMBERED_USER_KEY = 'smartLunch_remembered_username';

const Login = () => {
  const [username, setUsername] = useState(() => {
    try {
      return localStorage.getItem(REMEMBERED_USER_KEY) || '';
    } catch {
      return '';
    }
  });
  const [password, setPassword] = useState('');
  const [rememberUser, setRememberUser] = useState(() => {
    try {
      return !!localStorage.getItem(REMEMBERED_USER_KEY);
    } catch {
      return false;
    }
  });
  const [showPassword, setShowPassword] = useState(false);
  const [showError, setShowError] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isMobile, setIsMobile] = useState(window.innerWidth <= 768);
  const { login, user } = useAuth();
  const { loading: configLoading } = useConfig();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [sessionExpiredMsg, setSessionExpiredMsg] = useState('');

  // Mostrar mensaje cuando la sesión expiró (redirección desde apiClient con ?session=expired)
  useEffect(() => {
    const sessionExpired = searchParams.get('session') === 'expired';
    setSessionExpiredMsg(sessionExpired ? 'Tu sesión ha expirado. Por favor, ingresa de nuevo.' : '');
  }, [searchParams]);

  // Detectar cambios en el tamaño de pantalla
  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth <= 768);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Redirigir si ya está autenticado (solo si tiene id, no solo token)
  // Este useEffect solo se ejecuta cuando el usuario ya está autenticado al cargar la página
  useEffect(() => {
    if (user && user.token && user.id) {
      // Obtener el rol usando la función centralizada
      const userRole = user.role || user.jerarquia_nombre;
      // Decidir ruta según rol
      const rutaDestino = user.advertenciaLicencia ? '/usuarios' : (userRole === 'Cocina' ? '/despacho' : '/');
      navigate(rutaDestino, { replace: true });
    }
    // Solo necesitamos estas propiedades específicas, no el objeto completo para evitar re-renders innecesarios
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, user?.token, user?.role, navigate]);

  useEffect(() => {
    // Ocultar error solo cuando el usuario escribe de nuevo (no cuando se borran los campos por error de login)
    if (showError && (username || password)) {
      setShowError(false);
    }
    // showError no debe estar en dependencias para evitar loops: queremos ocultar el error cuando cambian username/password
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [username, password]);

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!username.trim() || !password.trim()) {
      setErrorMsg('Usuario y contraseña son requeridos');
      setShowError(true);
      return;
    }

    setIsLoading(true);
    setShowError(false);

    try {
      const userData = await login(username.trim(), password.trim());
      
      const userRole = userData?.role || userData?.jerarquia_nombre || userData?.jerarquia;
      const rutaDestino = userRole === 'Cocina' ? '/despacho' : '/';

      // Admin con usuarios excedidos: se avisa y se lo lleva a Usuarios para dar de baja a los sobrantes
      if (userData?.advertenciaLicencia) {
        setIsLoading(false);
        await Swal.fire({
          title: 'Atención',
          text: userData.advertenciaLicencia,
          icon: 'warning',
          confirmButtonText: 'Ir a Usuarios',
          confirmButtonColor: '#F34949',
          allowOutsideClick: false,
          didOpen: (popup) => {
            const ocultar = (el) => { el.style.cssText = 'display:none!important;visibility:hidden!important;height:0!important;overflow:hidden!important;'; };
            const ocultarCampos = () => popup
              .querySelectorAll('input, textarea, select, label, .swal2-input, .swal2-select, .swal2-textarea, .swal2-file, .swal2-file-label')
              .forEach(ocultar);
            ocultarCampos();
            setTimeout(ocultarCampos, 10);
          },
        });
      }

      // Si debe cambiar clave, ir directo a la página de cambio de contraseña (no popup)
      const rutaFinal = userData?.requiereCambioClave
        ? '/cambiar-contrasena'
        : (userData?.advertenciaLicencia ? '/usuarios' : rutaDestino);

      // Prefetch según destino: cocinero → lista Despacho (para mostrar rápido); resto → inicio Index (solo si no va a cambiar clave)
      if (userData && userData.id && !userData.requiereCambioClave) {
        if (userRole === 'Cocina') {
          const hoy = new Date();
          const fechaHoy = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`;
          const { comandasService, setPreloadListaPromise } = await import('../services/comandasService');
          const promise = comandasService.getLista(1, 5, fechaHoy, fechaHoy, 'P');
          setPreloadListaPromise(promise);
        } else {
          import('../services/inicioService').then(({ inicioService }) => {
            inicioService.getInicioWeb(userData.id).catch(() => {});
          });
        }
      }

      // Recordar usuario si el checkbox está marcado
      if (rememberUser) {
        try {
          localStorage.setItem(REMEMBERED_USER_KEY, username.trim());
        } catch { /* ignorar */ }
      } else {
        try {
          localStorage.removeItem(REMEMBERED_USER_KEY);
        } catch { /* ignorar */ }
      }

      navigate(rutaFinal, { replace: true });
    } catch (error) {
      setIsLoading(false);
      const message = error.message || 'Error de comunicación con el servidor';

      // Control de licencia: cartel de Warning en lugar del mensaje en rojo
      if (error.codigoLicencia) {
        setPassword('');
        await Swal.fire({
          title: 'Atención',
          text: message,
          icon: 'warning',
          confirmButtonText: 'Aceptar',
          confirmButtonColor: '#F34949',
          allowOutsideClick: false,
          // Algunos estilos globales muestran los inputs ocultos de SweetAlert: se ocultan (mismo criterio que CambiarContraseña)
          didOpen: (popup) => {
            const ocultar = (el) => { el.style.cssText = 'display:none!important;visibility:hidden!important;height:0!important;overflow:hidden!important;'; };
            const ocultarCampos = () => popup
              .querySelectorAll('input, textarea, select, label, .swal2-input, .swal2-select, .swal2-textarea, .swal2-file, .swal2-file-label')
              .forEach(ocultar);
            ocultarCampos();
            setTimeout(ocultarCampos, 10);
          },
        });
        return;
      }

      setErrorMsg(message);
      setShowError(true);
      // Si el usuario no puede iniciar sesión o está bloqueado, borrar usuario y contraseña
      if (message.includes('no puede iniciar sesión desde esta aplicación') || message.includes('está bloqueado')) {
        setUsername('');
        setPassword('');
      }
    }
  };


  if (configLoading) {
    return (
      <div className="se-pre-con">
        <span className="sr-only">Cargando configuración...</span>
      </div>
    );
  }

  return (
    <div className="login-container">
      <div className="container" style={{ paddingTop: 0, width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0, overflow: 'visible', minHeight: '100%', maxWidth: '100%' }}>
        <div className="d-flex justify-content-center" style={{ width: '100%', alignItems: 'center', padding: 0, overflow: 'visible' }}>
          <div className="user_card">
            <div className="d-flex justify-content-center">
              <div className="brand_logo_container">
                <Logo variant="login" text="Smart Lunch" />
              </div>
            </div>

            <div className="d-flex justify-content-center form_container">
              <form onSubmit={handleSubmit} noValidate>
                <div className="welcome-title">
                  <h4>Bienvenido</h4>
                  <p>Ingresa tus credenciales para continuar</p>
                  {sessionExpiredMsg && (
                    <p style={{ color: '#0097A7', fontWeight: 600, marginTop: '0.5rem', fontSize: '0.95rem', marginBottom: 0 }}>
                      {sessionExpiredMsg}
                    </p>
                  )}
                  {showError && (
                    <p style={{ 
                      color: '#F34949', 
                      fontWeight: 600, 
                      marginTop: '0.5rem', 
                      fontSize: '0.95rem',
                      marginBottom: 0
                    }}>
                      {errorMsg}
                    </p>
                  )}
                </div>

                <div className="input-group mb-3" style={{ marginBottom: isMobile ? '0.75rem' : '1.25rem' }}>
                  <div className="input-group-append">
                    <span className="input-group-text">
                      <i className="fas fa-user"></i>
                    </span>
                  </div>
                  <input
                    type="text"
                    id="view_username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="form-control input_user"
                    placeholder="Nombre de usuario"
                    autoComplete="username"
                    required
                    style={{ borderLeft: 'none', paddingLeft: '0.75rem', borderRadius: '0' }}
                  />
                </div>

                <div className="input-group mb-3" style={{ marginBottom: isMobile ? '0.75rem' : '1.25rem' }}>
                  <div className="input-group-append">
                    <span className="input-group-text">
                      <i className="fas fa-key"></i>
                    </span>
                  </div>
                  <input
                    type={showPassword ? "text" : "password"}
                    id="view_password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="form-control input_pass"
                    placeholder="Contraseña"
                    autoComplete="current-password"
                    required
                  />
                  <div className="input-group-append">
                    <button
                      className="btn btn-outline-secondary password-toggle-btn"
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                    >
                      <i className={showPassword ? "fa fa-eye-slash" : "fa fa-eye"}></i>
                    </button>
                  </div>
                </div>

                <div className="form-group mb-3 remember-user-row" style={{ marginBottom: isMobile ? '0.75rem' : '1.25rem' }}>
                  <label className="remember-user-label" htmlFor="rememberUser">
                    <input
                      type="checkbox"
                      id="rememberUser"
                      checked={rememberUser}
                      onChange={(e) => setRememberUser(e.target.checked)}
                      className="remember-user-checkbox"
                    />
                    <span>Recordar usuario</span>
                  </label>
                </div>

                <div className="d-flex justify-content-center login_container" style={{ marginTop: isMobile ? '1rem' : '1.5rem', marginBottom: 0 }}>
                  <button
                    type="submit"
                    className="btn login_btn"
                    disabled={isLoading}
                    style={{ 
                      fontWeight: 600, 
                      letterSpacing: '0.5px', 
                      borderRadius: '8px',
                      position: 'relative',
                      minWidth: '120px'
                    }}
                  >
                    {isLoading ? (
                      <>
                        <span className="spinner-border spinner-border-sm mr-2" role="status" aria-hidden="true" style={{ 
                          width: '1rem', 
                          height: '1rem', 
                          borderWidth: '0.15em',
                          marginRight: '0.5rem'
                        }}></span>
                        Ingresando...
                      </>
                    ) : (
                      <>
                        Ingresar <i className="fas fa-arrow-right ml-2"></i>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Login;

