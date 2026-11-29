import React, { useState, useEffect, useCallback } from 'react';
import { plantasService } from '../services/plantasService';
import { catalogosService } from '../services/catalogosService';
import { useSmartTime } from '../contexts/SmartTimeContext';
import Swal from 'sweetalert2';
import AgregarButton from '../components/AgregarButton';
import Buscador from '../components/Buscador';
import DataTable from '../components/DataTable';
import BotonAyuda from '../components/BotonAyuda';
import SelectorRegistros from '../components/SelectorRegistros';
import { usePaginacion } from '../hooks/usePaginacion';
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import { addPdfReportHeader } from '../utils/pdfReportHeader';
import ExcelJS from 'exceljs';
import { addExcelReportHeader } from '../utils/excelReportHeader';
import './Usuarios.css';

const MANUAL_PLANTAS = [
  {
    tipo: 'parrafo',
    texto:
      'Un comedor es una sede física donde se sirve comida. Si la empresa tiene más de un ' +
      'comedor, cada uno se carga acá para poder separar menús, usuarios y reportes por comedor.',
  },
  { tipo: 'subtitulo', texto: 'Campos' },
  {
    tipo: 'tabla',
    head: ['Campo', 'Qué es'],
    body: [
      ['Nombre', 'Nombre del comedor'],
      ['Descripción', 'Texto libre opcional'],
      ['Comedor del tótem', 'Si está activado, la pantalla del tótem muestra el menú cargado para este comedor. Solo un comedor puede serlo.'],
    ],
  },
  { tipo: 'subtitulo', texto: 'Dónde se usa' },
  {
    tipo: 'lista',
    items: [
      'Se asigna a cada usuario (de qué comedor es habitual).',
      'Se asigna a cada plato del Menú del Día (en qué comedor está disponible).',
      'Es una de las condiciones disponibles en Reglas de Bonificación.',
      'Filtra el Menú del Día y los reportes de gestión/facturación.',
    ],
  },
  { tipo: 'subtitulo', texto: 'Cómo administrar' },
  {
    tipo: 'lista',
    items: [
      'Agregar: botón "+ Agregar" arriba del listado.',
      'Editar / Dar de baja / Activar: íconos en la fila.',
      'El comedor "predeterminado" se marca desde el listado con el botón de estrella, no desde el formulario.',
      'El comedor del tótem se marca desde el formulario con el switch "Comedor del tótem". Si otro comedor ya lo era, se le quita automáticamente (se pide confirmación). En el listado se identifica con la etiqueta "Tótem".',
      'Si ningún comedor está marcado como tótem, el tótem muestra el menú del comedor de cada usuario.',
    ],
  },
];

const Planta = () => {
  const [plantas, setPlantas] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [plantaEditando, setPlantaEditando] = useState(null);
  const [filtro, setFiltro] = useState('');
  const [filtroActivo, setFiltroActivo] = useState('activo'); // 'activo' o 'inactivo'
  const [vista, setVista] = useState('lista'); // 'lista' o 'editar' o 'crear'
  
  // Estado de paginación
  const {
    currentPage, setCurrentPage,
    pageSize, setPageSize,
    totalPages, setTotalPages,
    totalItems, setTotalItems,
    opcionesPageSize,
    handlePageChange,
  } = usePaginacion(5);

  // Estado del formulario
  const [formData, setFormData] = useState({
    id: null,
    nombre: '',
    descripcion: '',
    es_totem: false,
  });

  // SmartTime: si está habilitado, se muestra campo por defecto y opción de establecerlo (validado al entrar)
  const { smarTimeHabilitado } = useSmartTime();

  // Cargar plantas usando /api/planta/lista con paginación
  const cargarPlantas = useCallback(async (page = 1, searchTerm = '', mostrarActivos = true) => {
    try {
      setIsLoading(true);
      
      // Siempre traer de a pageSize registros y armar tabs según la cantidad total
      const data = await plantasService.getPlantasLista(
        page,
        pageSize,
        searchTerm,
        mostrarActivos
      );

      console.log('=== PLANTAS: datos que devuelve el backend ===', data);
      if (data?.items) {
        console.log('=== PLANTAS: items (plantas) ===', data.items);
      }

      // El backend devuelve estructura paginada: { page, pageSize, totalItems, totalPages, items: [...] }
      let plantasData = [];
      if (data.items && Array.isArray(data.items)) {
        plantasData = data.items;
      } else if (Array.isArray(data)) {
        plantasData = data;
      } else if (data.data && Array.isArray(data.data)) {
        plantasData = data.data;
      }
      
      // Normalizar los datos del DTO (PascalCase a minúsculas) para consistencia
      const plantasNormalizadas = plantasData.map(planta => ({
        id: planta.Id || planta.id,
        nombre: planta.Nombre || planta.nombre || '',
        descripcion: planta.Descripcion || planta.descripcion || '',
        activo: planta.Deletemark !== undefined ? !planta.Deletemark : (planta.activo !== undefined ? planta.activo : true),
        Deletemark: planta.Deletemark,
        is_default: planta.Is_default === 1 || planta.Is_default === true || planta.is_default === 1 || planta.is_default === true || planta.IsDefault === 1 || planta.IsDefault === true,
        es_totem: planta.EsTotem === true || planta.es_totem === true,
      }));

      const totalItemsBackend = data.totalItems ?? data.totalCount ?? plantasNormalizadas.length;
      const totalPagesBackend = data.totalPages ?? (Math.ceil(Number(totalItemsBackend) / pageSize) || 1);
      
      setPlantas(plantasNormalizadas);
      setTotalPages(totalPagesBackend);
      setTotalItems(totalItemsBackend);
    } catch (error) {
      if (!error.redirectToLogin) {
        Swal.fire({
          title: 'Error',
          text: error.message || 'Error al cargar los comedores',
          icon: 'error',
          confirmButtonText: 'Aceptar',
          confirmButtonColor: '#F34949',
        });
      }
      
      setPlantas([]);
      setTotalPages(1);
      setTotalItems(0);
    } finally {
      setIsLoading(false);
    }
  }, [pageSize]);

  // Cuando cambia el filtro o filtroActivo, resetear a página 1
  useEffect(() => {
    setCurrentPage(1);
  }, [filtro, filtroActivo]);

  // Cargar plantas cuando cambia la página, el filtro o el filtroActivo
  useEffect(() => {
    const soloActivos = filtroActivo === 'activo';
    cargarPlantas(currentPage, filtro, soloActivos);
  }, [currentPage, filtro, filtroActivo, cargarPlantas]);

  // Manejar cambio de input
  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  // Validar formulario
  const validarFormulario = () => {
    const errores = [];
    let primerCampoConError = '';

    const addError = (message, fieldId) => {
      errores.push(message);
      if (!primerCampoConError) primerCampoConError = fieldId;
    };

    if (!formData.nombre.trim()) {
      addError('El nombre es requerido', 'nombre');
    }

    if (errores.length > 0) {
      Swal.fire({
        title: 'Error de validación',
        html: '<div style="text-align: left;"><p>Los siguientes campos son obligatorios:</p><ul style="margin: 0; padding-left: 20px;">' + 
              errores.map(err => `<li>${err}</li>`).join('') + 
              '</ul></div>',
        icon: 'error',
        confirmButtonText: 'Aceptar',
        confirmButtonColor: '#F34949',
      }).then(() => {
        if (primerCampoConError) {
          const campo = document.getElementById(primerCampoConError);
          if (campo) {
            campo.scrollIntoView({ behavior: 'smooth', block: 'center' });
            campo.focus();
          }
        }
      });
      return false;
    }

    return true;
  };

  // Guardar planta (crear o actualizar)
  const handleGuardar = async () => {
    if (!validarFormulario()) {
      return;
    }

    // Comedor del tótem: es único. Si otro comedor ya lo es, se avisa que se le va a quitar.
    if (formData.es_totem) {
      try {
        const totemActual = await plantasService.getComedorTotem();
        const idTotemActual = totemActual ? (totemActual.Id ?? totemActual.id) : null;
        if (idTotemActual && String(idTotemActual) !== String(formData.id)) {
          const confirmacion = await Swal.fire({
            title: 'Comedor del tótem',
            text: `El comedor "${totemActual.Nombre ?? totemActual.nombre}" es actualmente el del tótem. Si continúa, el tótem pasará a mostrar el menú de "${formData.nombre.trim()}".`,
            icon: 'warning',
            showCancelButton: true,
            confirmButtonText: 'Continuar',
            cancelButtonText: 'Cancelar',
            confirmButtonColor: '#343A40',
            cancelButtonColor: '#F34949',
          });
          if (!confirmacion.isConfirmed) return;
        }
      } catch (error) {
        // Si no se pudo consultar, se guarda igual: el backend garantiza que quede un solo comedor tótem
      }
    }

    try {
      setIsLoading(true);

      const plantaData = {
        id: formData.id,
        nombre: formData.nombre.trim(),
        descripcion: formData.descripcion?.trim() || null,
        es_totem: formData.es_totem === true,
      };

      if (plantaEditando) {
        await plantasService.actualizarPlanta(plantaData);
        Swal.fire({
          title: 'Éxito',
          text: 'Comedor actualizado correctamente',
          icon: 'success',
          timer: 3000,
          timerProgressBar: true,
          showConfirmButton: false,
          allowOutsideClick: true,
        });
      } else {
        await plantasService.crearPlanta(plantaData);
        Swal.fire({
          title: 'Éxito',
          text: 'Comedor creado correctamente',
          icon: 'success',
          timer: 3000,
          timerProgressBar: true,
          showConfirmButton: false,
          allowOutsideClick: true,
        });
      }

      handleVolverALista();
      const soloActivos = filtroActivo === 'activo';
      cargarPlantas(currentPage, filtro, soloActivos);
    } catch (error) {
      // Error al guardar planta
      
      if (!error.redirectToLogin) {
        // Extraer el mensaje del error del backend
        let errorMessage = 'Error al guardar el comedor';
        if (error.message) {
          errorMessage = error.message;
        } else if (error.response?.data?.message) {
          errorMessage = error.response.data.message;
        } else if (error.response?.data?.Message) {
          errorMessage = error.response.data.Message;
        } else if (error.response?.data) {
          // Si el backend devuelve el mensaje directamente en data
          errorMessage = typeof error.response.data === 'string' 
            ? error.response.data 
            : error.response.data.message || error.response.data.Message || errorMessage;
        }
        
        Swal.fire({
          title: 'Error',
          text: errorMessage,
          icon: 'error',
          confirmButtonText: 'Aceptar',
          confirmButtonColor: '#F34949',
        });
      }
    } finally {
      setIsLoading(false);
    }
  };

  // Crear nueva planta
  const handleCrearPlanta = () => {
    setPlantaEditando(null);
    setFormData({
      id: null,
      nombre: '',
      descripcion: '',
      es_totem: false,
    });
    setVista('crear');
  };

  // Editar planta
  const handleEditarPlanta = async (planta) => {
    try {
      setIsLoading(true);
      // Obtener el ID de la planta
      const plantaId = planta.id || planta.Id || planta.ID || planta.planta_id || planta.PlantaId;
      
      if (!plantaId) {
        Swal.fire({
          title: 'Error',
          text: 'No se pudo obtener el ID del comedor',
          icon: 'error',
          confirmButtonText: 'Aceptar',
          confirmButtonColor: '#F34949',
        });
        return;
      }
      
      // Cargar los datos completos desde el endpoint
      const plantaData = await plantasService.getPlantaPorId(plantaId);
      
      // El backend devuelve datos en PascalCase, extraer solo id, nombre y descripcion
      setPlantaEditando(plantaData);
      setFormData({
        id: plantaData.Id || plantaData.id || plantaId,
        nombre: plantaData.Nombre || plantaData.nombre || '',
        descripcion: plantaData.Descripcion || plantaData.descripcion || '',
        es_totem: plantaData.EsTotem === true || plantaData.es_totem === true,
      });
      setVista('editar');
    } catch (error) {
      if (!error.redirectToLogin) {
        Swal.fire({
          title: 'Error',
          text: error.message || 'Error al cargar los datos del comedor',
          icon: 'error',
          confirmButtonText: 'Aceptar',
          confirmButtonColor: '#F34949',
        });
      }
    } finally {
      setIsLoading(false);
    }
  };

  // Volver a la lista
  const handleVolverALista = () => {
    setPlantaEditando(null);
    setFormData({
      id: null,
      nombre: '',
      descripcion: '',
      es_totem: false,
    });
    setVista('lista');
  };

  // Exportar a PDF (todos los datos, sin paginación)
  const handleExportarPDF = async () => {
    try {
      const soloActivos = filtroActivo === 'activo';
      const data = await plantasService.getPlantasLista(1, 99999, filtro, soloActivos);
      const plantasData = data?.items && Array.isArray(data.items) ? data.items : (Array.isArray(data) ? data : (data?.data && Array.isArray(data.data) ? data.data : []));
      const plantasParaExportar = plantasData.map(planta => ({
        ...planta,
        nombre: planta.Nombre || planta.nombre || '',
        descripcion: planta.Descripcion || planta.descripcion || '',
        is_default: planta.Is_default === 1 || planta.Is_default === true || planta.is_default === 1 || planta.is_default === true || planta.IsDefault === 1 || planta.IsDefault === true,
      }));

      const doc = new jsPDF();
      const startY = await addPdfReportHeader(doc, 'Listado de Comedores');
      
      const tableData = plantasParaExportar.map(planta => [
        (smarTimeHabilitado && planta.is_default ? (planta.nombre || '-') + ' (campo por defecto)' : (planta.nombre || '-')),
        planta.descripcion || '-',
      ]);
      
      doc.autoTable({
        startY,
        head: [['Nombre', 'Descripción']],
        body: tableData,
        styles: { fontSize: 8 },
        headStyles: { fillColor: [52, 58, 64], textColor: 255, fontStyle: 'bold' },
        alternateRowStyles: { fillColor: [245, 245, 245] },
      });
      
      const fileName = `comedores_${new Date().toISOString().split('T')[0]}.pdf`;
      doc.save(fileName);
      
      Swal.fire({
        title: 'Éxito',
        text: 'El listado se ha exportado correctamente en formato PDF',
        icon: 'success',
        timer: 3000,
        timerProgressBar: true,
        showConfirmButton: false,
        allowOutsideClick: true,
      });
    } catch (error) {
      // Error al exportar PDF
      Swal.fire({
        title: 'Error',
        text: 'Error al exportar el listado a PDF',
        icon: 'error',
        confirmButtonText: 'Aceptar',
        confirmButtonColor: '#F34949',
      });
    }
  };

  // Exportar a Excel (todos los datos, sin paginación)
  const handleExportarExcel = async () => {
    try {
      const soloActivos = filtroActivo === 'activo';
      const data = await plantasService.getPlantasLista(1, 99999, filtro, soloActivos);
      const plantasData = data?.items && Array.isArray(data.items) ? data.items : (Array.isArray(data) ? data : (data?.data && Array.isArray(data.data) ? data.data : []));
      const plantasParaExportar = plantasData.map(planta => ({
        ...planta,
        nombre: planta.Nombre || planta.nombre || '',
        descripcion: planta.Descripcion || planta.descripcion || '',
        is_default: planta.Is_default === 1 || planta.Is_default === true || planta.is_default === 1 || planta.is_default === true || planta.IsDefault === 1 || planta.IsDefault === true,
      }));

      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet('Comedores');
      const startRow = await addExcelReportHeader(workbook, worksheet, 'Listado de Comedores');

      worksheet.getRow(startRow).values = ['Nombre', 'Descripción'];
      worksheet.getRow(startRow).font = { bold: true };
      plantasParaExportar.forEach(planta => {
        worksheet.addRow([
          (smarTimeHabilitado && planta.is_default ? (planta.nombre || '') + ' (campo por defecto)' : (planta.nombre || '')),
          planta.descripcion || '',
        ]);
      });
      worksheet.columns = [{ width: 20 }, { width: 40 }];

      const fileName = `comedores_${new Date().toISOString().split('T')[0]}.xlsx`;
      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);
      
      Swal.fire({
        title: 'Éxito',
        text: 'El listado se ha exportado correctamente en formato Excel',
        icon: 'success',
        timer: 3000,
        timerProgressBar: true,
        showConfirmButton: false,
        allowOutsideClick: true,
      });
    } catch (error) {
      // Error al exportar Excel
      Swal.fire({
        title: 'Error',
        text: 'Error al exportar el listado a Excel',
        icon: 'error',
        confirmButtonText: 'Aceptar',
        confirmButtonColor: '#F34949',
      });
    }
  };

  // Renderizar vista de formulario (crear/editar)
  if (vista === 'crear' || vista === 'editar') {
    return (
      <div className="container-fluid" style={{ padding: 0, backgroundColor: 'white' }}>
        {/* Barra negra con título */}
        <div className="page-title-bar">
          <div style={{ display: 'flex', alignItems: 'center', paddingLeft: '1.5rem' }}>
            <button
              type="button"
              className="btn btn-link text-white mr-3"
              onClick={handleVolverALista}
              style={{ padding: 0, textDecoration: 'none', fontSize: '1.2rem', border: 'none', background: 'none' }}
            >
              <i className="fa fa-arrow-left"></i>
            </button>
            <h3>
              {vista === 'editar' ? 'Editar Comedor' : 'Nuevo Comedor'}
            </h3>
          </div>
        </div>
        
        {/* Barra informativa para creación */}
        {vista === 'crear' && (
          <div className="usuarios-info-bar" style={{ backgroundColor: '#E0F7FA', borderLeft: '4px solid #0097A7' }}>
            <i className="fa fa-info-circle" style={{ color: '#0097A7' }}></i>
            <span style={{ color: '#0097A7' }}>Creando nuevo comedor - Complete los campos obligatorios para guardar.</span>
          </div>
        )}

        {/* Barra informativa para edición */}
        {vista === 'editar' && (
          <div className="usuarios-info-bar" style={{ backgroundColor: '#E0F7FA', borderLeft: '4px solid #0097A7' }}>
            <i className="fa fa-pencil-alt" style={{ color: '#0097A7' }}></i>
            <span style={{ color: '#0097A7' }}>Editando comedor - Modifique los campos necesarios y guarde los cambios.</span>
          </div>
        )}

        <div className="usuarios-form-container">
          <form>
            <div className="form-section">
              <div className="form-section-title">
                <i className="fa fa-building mr-2"></i>
                <span>Información del Comedor</span>
              </div>
              <div className="form-section-content">
                <div className="row">
                  <div className="col-md-6">
                    <div className="form-group">
                      <label htmlFor="nombre">
                        Nombre <span style={{ color: '#F34949' }}>*</span>
                      </label>
                      <input
                        type="text"
                        className="form-control"
                        id="nombre"
                        name="nombre"
                        value={formData.nombre || ''}
                        onChange={handleInputChange}
                        required
                        placeholder="Ingrese el nombre del comedor"
                      />
                    </div>
                  </div>
                  <div className="col-md-6">
                    <div className="form-group">
                      <label htmlFor="descripcion">Descripción</label>
                      <input
                        type="text"
                        className="form-control"
                        id="descripcion"
                        name="descripcion"
                        value={formData.descripcion || ''}
                        onChange={handleInputChange}
                        placeholder="Ingrese una descripción (opcional)"
                      />
                    </div>
                  </div>
                </div>
                <div className="row">
                  <div className="col-md-6">
                    <div className="form-group">
                      <label htmlFor="es_totem" style={{ display: 'block' }}>Comedor del tótem</label>
                      {/* Switch como botón (role="switch"): los estilos globales afectan a los input checkbox */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                        <button
                          type="button"
                          id="es_totem"
                          role="switch"
                          aria-checked={formData.es_totem === true}
                          onClick={() => setFormData((prev) => ({ ...prev, es_totem: !prev.es_totem }))}
                          disabled={isLoading}
                          title={formData.es_totem ? 'Desactivar como comedor del tótem' : 'Activar como comedor del tótem'}
                          style={{
                            position: 'relative',
                            width: '46px',
                            height: '24px',
                            padding: 0,
                            border: 'none',
                            borderRadius: '12px',
                            backgroundColor: formData.es_totem ? '#0097A7' : '#ced4da',
                            cursor: isLoading ? 'not-allowed' : 'pointer',
                            transition: 'background-color 0.2s',
                            flexShrink: 0,
                          }}
                        >
                          <span
                            aria-hidden="true"
                            style={{
                              position: 'absolute',
                              top: '3px',
                              left: formData.es_totem ? '25px' : '3px',
                              width: '18px',
                              height: '18px',
                              borderRadius: '50%',
                              backgroundColor: 'white',
                              boxShadow: '0 1px 2px rgba(0,0,0,0.3)',
                              transition: 'left 0.2s',
                            }}
                          />
                        </button>
                        <span style={{ color: formData.es_totem ? '#0097A7' : '#6c757d', fontWeight: formData.es_totem ? 600 : 'normal' }}>
                          {formData.es_totem ? 'Sí' : 'No'}
                        </span>
                      </div>
                      <small style={{ color: '#6c757d', display: 'block', marginTop: '0.35rem' }}>
                        El tótem muestra el menú cargado para este comedor. Solo un comedor puede ser el del tótem.
                      </small>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Leyenda de campos requeridos */}
            <div className="row mt-2">
              <div className="col-12">
                <small style={{ color: '#6c757d' }}>
                  <i className="fa fa-exclamation-triangle mr-1" style={{ color: '#ffc107' }} aria-hidden="true"></i>
                  Los campos con * son requeridos
                </small>
              </div>
            </div>

            <div className="row mt-3">
              <div className="col-12 d-flex justify-content-end">
                <button
                  type="button"
                  className="btn mr-2"
                  onClick={handleVolverALista}
                  disabled={isLoading}
                  style={{
                    backgroundColor: '#F34949',
                    borderColor: '#F34949',
                    color: 'white'
                  }}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={handleGuardar}
                  disabled={isLoading}
                  style={{
                    backgroundColor: '#343A40',
                    borderColor: '#343A40',
                    color: 'white'
                  }}
                >
                  {isLoading ? (
                    <>
                      <span className="spinner-border spinner-border-sm mr-2" role="status" aria-hidden="true"></span>
                      Guardando...
                    </>
                  ) : (
                    'Guardar'
                  )}
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>
    );
  }

  // Renderizar vista de lista
  return (
    <div className="container-fluid" style={{ padding: 0 }}>
      {/* Barra negra con título Comedores */}
      <div className="page-title-bar" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <h3 style={{ margin: 0 }}>
          <i className="fa fa-building mr-2" aria-hidden="true"></i>Comedores
        </h3>
        <BotonAyuda titulo="Manual — Comedores" contenido={MANUAL_PLANTAS} nombreArchivo="manual_comedores.pdf" />
      </div>
      
      <div style={{ paddingTop: '1.5rem', paddingLeft: '3rem', paddingRight: '3rem', width: '100%', boxSizing: 'border-box' }}>
        {/* Botón Agregar */}
        <div style={{ marginBottom: '1rem' }}>
          <AgregarButton onClick={handleCrearPlanta} />
        </div>

        {/* Filtro de búsqueda con botones de exportación */}
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: '0.5rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
          <div style={{ flex: '1', minWidth: '300px' }}>
            <Buscador 
              filtro={filtro}
              setFiltro={setFiltro}
              placeholder="Filtrar por nombre, descripción..."
            />
          </div>
          
          {/* Filtro de estado (Activos/Inactivos) */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <label
              htmlFor="filtroActivo"
              style={{
                fontSize: '0.9rem',
                fontWeight: 'normal',
                color: '#495057',
                margin: 0,
                whiteSpace: 'nowrap'
              }}
            >
              Estado:
            </label>
            <select
              id="filtroActivo"
              value={filtroActivo}
              onChange={(e) => setFiltroActivo(e.target.value)}
              style={{
                padding: '0.375rem 0.75rem',
                fontSize: '0.9rem',
                border: '1px solid #ced4da',
                borderRadius: '0.25rem',
                backgroundColor: 'white',
                color: '#495057',
                cursor: 'pointer',
                minWidth: '120px'
              }}
            >
              <option value="activo">Activos</option>
              <option value="inactivo">Inactivos</option>
            </select>
          </div>
          
          {/* Botones de exportación (solo iconos) */}
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button
              type="button"
              className="btn"
              onClick={handleExportarPDF}
              disabled={totalItems === 0}
              title="Exportar a PDF"
              style={{
                backgroundColor: '#dc3545',
                borderColor: '#dc3545',
                color: 'white',
                padding: '0.375rem 0.5rem',
                width: '36px',
                height: '36px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '1rem'
              }}
            >
              <i className="fa fa-file-pdf" aria-hidden="true"></i>
            </button>
            
            <button
              type="button"
              className="btn"
              onClick={handleExportarExcel}
              disabled={totalItems === 0}
              title="Exportar a Excel"
              style={{
                backgroundColor: '#28a745',
                borderColor: '#28a745',
                color: 'white',
                padding: '0.375rem 0.5rem',
                width: '36px',
                height: '36px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '1rem'
              }}
            >
              <i className="fa fa-file-excel" aria-hidden="true"></i>
            </button>
          </div>
        </div>

        {/* Tabla de plantas */}
        <DataTable
          columns={[
            {
              key: 'nombre',
              field: 'nombre',
              label: 'Nombre',
              render: (val, row) => {
                const esDefault = row.is_default === 1 || row.is_default === true || row.Is_default === 1 || row.Is_default === true || row.isDefault === 1 || row.isDefault === true;
                const nombre = val || row.nombre || '-';
                return (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                    {smarTimeHabilitado && esDefault && (
                      <span className="badge" style={{ backgroundColor: '#e6a23c', color: 'white', fontSize: '0.7rem', fontWeight: 'normal', padding: '0.2rem 0.4rem' }} title="Campo por defecto">
                        <i className="fa fa-star" aria-hidden="true"></i>
                      </span>
                    )}
                    {nombre}
                    {row.es_totem && (
                      <span className="badge" style={{ backgroundColor: '#0097A7', color: 'white', fontSize: '0.7rem', fontWeight: 'normal', padding: '0.2rem 0.4rem' }} title="El tótem muestra el menú de este comedor">
                        <i className="fa fa-desktop mr-1" aria-hidden="true"></i>Tótem
                      </span>
                    )}
                  </span>
                );
              },
            },
            { key: 'descripcion', field: 'descripcion', label: 'Descripción' },
          ]}
          data={plantas}
          isLoading={isLoading}
          emptyMessage={
            filtro
              ? 'No se encontraron comedores que coincidan con la búsqueda'
              : filtroActivo === 'activo'
                ? 'No hay comedores registrados Activos'
                : filtroActivo === 'inactivo'
                  ? 'No hay comedores registrados Inactivos'
                  : 'No hay comedores registrados'
          }
          onEdit={handleEditarPlanta}
          canEdit={(planta) => {
            // Si estamos en el filtro de "Inactivos", no mostrar el botón de editar
            if (filtroActivo === 'inactivo') {
              return false;
            }
            // Si estamos en el filtro de "Activos", todos las plantas mostradas están activas
            if (filtroActivo === 'activo') {
              return true;
            }
            // Por defecto, usar el campo normalizado 'activo'
            const isActivo = planta.activo === true || planta.activo === 1 || planta.activo === 'true' || planta.activo === '1';
            return isActivo; // Solo se puede editar si está activo
          }}
          onDelete={(planta) => {
            // No permitir eliminar si es campo por defecto (solo cuando SmartTime está habilitado)
            const esDefault = smarTimeHabilitado && (planta.is_default === 1 || planta.is_default === true || planta.Is_default === 1 || planta.Is_default === true);
            if (esDefault) {
              Swal.fire({
                title: 'No permitido',
                text: 'Este campo está por defecto, no puede darse de baja.',
                icon: 'warning',
                confirmButtonText: 'Aceptar',
                confirmButtonColor: '#F34949',
              });
              return;
            }
            // No permitir eliminar si solo hay una planta
            if (totalItems === 1) {
              Swal.fire({
                title: 'No permitido',
                text: 'No se puede dar de baja el único comedor disponible. Debe haber al menos un comedor en el sistema.',
                icon: 'warning',
                confirmButtonText: 'Aceptar',
                confirmButtonColor: '#F34949',
              });
              return;
            }
            
            Swal.fire({
              title: '¿Está seguro?',
              text: `¿Desea dar de baja el comedor ${planta.nombre}?`,
              icon: 'warning',
              showCancelButton: true,
              confirmButtonColor: '#F34949',
              cancelButtonColor: '#6c757d',
              confirmButtonText: 'Sí, dar de baja',
              cancelButtonText: 'Cancelar',
            }).then(async (result) => {
              if (result.isConfirmed) {
                try {
                  // Intentar obtener el ID de diferentes formas posibles
                  const plantaId = planta.id || planta.Id || planta.ID || planta.planta_id || planta.PlantaId;
                  
                  if (!plantaId && plantaId !== 0) {
                    Swal.fire({
                      title: 'Error',
                      text: 'No se pudo obtener el ID del comedor. Por favor, intente nuevamente.',
                      icon: 'error',
                      confirmButtonText: 'Aceptar',
                      confirmButtonColor: '#F34949',
                    });
                    return;
                  }
                  
                  await plantasService.eliminarPlanta(plantaId);
                  Swal.fire({
                    title: 'Éxito',
                    text: 'Comedor dado de baja correctamente',
                    icon: 'success',
                    timer: 3000,
                    timerProgressBar: true,
                    showConfirmButton: false,
                  });
                  const soloActivos = filtroActivo === 'activo';
                  cargarPlantas(currentPage, filtro, soloActivos);
                } catch (error) {
                  if (!error.redirectToLogin) {
                    Swal.fire({
                      title: 'Error',
                      text: error.message || 'Error al dar de baja el comedor',
                      icon: 'error',
                      confirmButtonText: 'Aceptar',
                      confirmButtonColor: '#F34949',
                    });
                  }
                }
              }
            });
          }}
              canDelete={(planta) => {
                // No permitir eliminar si la planta está inactiva
                // Función helper para determinar si una planta está inactiva
                const rawActivo = planta.activo !== undefined ? planta.activo :
                                 planta.isActive !== undefined ? planta.isActive :
                                 planta.Activo !== undefined ? planta.Activo :
                                 planta.deletemark !== undefined ? !planta.deletemark :
                                 planta.Deletemark !== undefined ? !planta.Deletemark :
                                 planta.deleteMark !== undefined ? !planta.deleteMark :
                                 undefined;
                
                // Convertir a boolean si viene como string o número
                let isInactivo = false;
                if (rawActivo !== undefined) {
                  isInactivo = rawActivo === false ||
                              rawActivo === 0 ||
                              rawActivo === 'false' ||
                              rawActivo === '0' ||
                              String(rawActivo).toLowerCase() === 'false';
                } else {
                  // Si no hay información, asumir activo (mostrar botón eliminar)
                  isInactivo = false;
                }
                
                // Si está inactivo, no mostrar botón de eliminar
                return !isInactivo;
              }}
              renderActions={(planta) => {
                // Función helper para determinar si una planta está inactiva
                const rawActivo = planta.activo !== undefined ? planta.activo :
                                 planta.isActive !== undefined ? planta.isActive :
                                 planta.Activo !== undefined ? planta.Activo :
                                 planta.deletemark !== undefined ? !planta.deletemark :
                                 planta.Deletemark !== undefined ? !planta.Deletemark :
                                 planta.deleteMark !== undefined ? !planta.deleteMark :
                                 undefined;
                
                // Convertir a boolean si viene como string o número
                let isInactivo = false;
                if (rawActivo !== undefined) {
                  isInactivo = rawActivo === false ||
                              rawActivo === 0 ||
                              rawActivo === 'false' ||
                              rawActivo === '0' ||
                              String(rawActivo).toLowerCase() === 'false';
                }
                
                // Si está inactivo, mostrar botón de activar
                if (isInactivo) {
                  return (
                    <button
                      className="btn btn-sm btn-success"
                      onClick={() => {
                        Swal.fire({
                          title: '¿Está seguro?',
                          text: `¿Desea activar el comedor ${planta.nombre}?`,
                          icon: 'question',
                          showCancelButton: true,
                          confirmButtonColor: '#28a745',
                          cancelButtonColor: '#6c757d',
                          confirmButtonText: 'Sí, activar',
                          cancelButtonText: 'Cancelar',
                        }).then(async (result) => {
                          if (result.isConfirmed) {
                            try {
                              const plantaId = planta.id || planta.Id || planta.ID || planta.planta_id || planta.PlantaId;
                              await plantasService.activarPlanta(plantaId);
                              Swal.fire({
                                title: 'Activado',
                                text: 'Comedor activado correctamente',
                                icon: 'success',
                                timer: 3000,
                                timerProgressBar: true,
                                showConfirmButton: false,
                                allowOutsideClick: true,
                              });
                              const soloActivos = filtroActivo === 'activo';
                              cargarPlantas(currentPage, filtro, soloActivos);
                            } catch (error) {
                              if (!error.redirectToLogin) {
                                Swal.fire({
                                  title: 'Error',
                                  text: error.message || 'Error al activar el comedor',
                                  icon: 'error',
                                  confirmButtonText: 'Aceptar',
                                  confirmButtonColor: '#F34949',
                                });
                              }
                            }
                          }
                        });
                      }}
                      title="Activar"
                      style={{ marginRight: '0.5rem' }}
                    >
                      <i className="fa fa-check"></i>
                    </button>
                  );
                }
                // Si está activo, SmartTime habilitado y no es por defecto, mostrar botón estrella
                const esDefault = planta.is_default === 1 || planta.is_default === true || planta.Is_default === 1 || planta.Is_default === true;
                if (smarTimeHabilitado && !esDefault) {
                  return (
                    <button
                      className="btn btn-sm"
                      onClick={() => {
                        Swal.fire({
                          title: 'Campo por defecto',
                          text: `¿Desea establecer "${planta.nombre}" como comedor por defecto?`,
                          icon: 'question',
                          showCancelButton: true,
                          confirmButtonColor: '#F34949',
                          cancelButtonColor: '#6c757d',
                          confirmButtonText: 'Sí, establecer',
                          cancelButtonText: 'Cancelar',
                        }).then(async (result) => {
                          if (result.isConfirmed) {
                            try {
                              const plantaId = planta.id || planta.Id || planta.ID || planta.planta_id || planta.PlantaId;
                              await catalogosService.setDefault('planta', plantaId);
                              Swal.fire({
                                title: 'Establecido',
                                text: 'Comedor establecido como por defecto',
                                icon: 'success',
                                timer: 3000,
                                timerProgressBar: true,
                                showConfirmButton: false,
                                allowOutsideClick: true,
                              });
                              const soloActivos = filtroActivo === 'activo';
                              cargarPlantas(currentPage, filtro, soloActivos);
                            } catch (error) {
                              if (!error.redirectToLogin) {
                                Swal.fire({
                                  title: 'Error',
                                  text: error.message || 'Error al establecer el comedor por defecto',
                                  icon: 'error',
                                  confirmButtonText: 'Aceptar',
                                  confirmButtonColor: '#F34949',
                                });
                              }
                            }
                          }
                        });
                      }}
                      title="Establecer como por defecto"
                      style={{ width: '31px', height: '31px', padding: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', backgroundColor: '#e6a23c', color: 'white', borderColor: '#e6a23c', flexShrink: 0 }}
                    >
                      <i className="fa fa-star" aria-hidden="true"></i>
                    </button>
                  );
                }
                return null;
              }}
          pageSize={pageSize}
          enablePagination={false}
        />

        {/* Controles de paginación y combo de registros a mostrar */}
        {totalItems > 0 && (
          <div className="d-flex justify-content-between align-items-center mt-3 mb-4 flex-nowrap" style={{ gap: '1.5rem' }}>
            <div className="d-flex align-items-center flex-nowrap" style={{ gap: '1.25rem' }}>
              <SelectorRegistros pageSize={pageSize} opciones={opcionesPageSize} onChange={setPageSize} className="d-flex align-items-center" />
              <span className="text-muted" style={{ whiteSpace: 'nowrap', fontSize: '0.9rem' }}>
                Mostrando página {currentPage} de {totalPages} ({totalItems} plantas)
              </span>
            </div>
            <nav>
              <ul className="pagination mb-0">
                <li className={`page-item ${currentPage === 1 ? 'disabled' : ''}`}>
                  <button
                    className="page-link"
                    onClick={() => handlePageChange(currentPage - 1)}
                    disabled={currentPage === 1}
                  >
                    Anterior
                  </button>
                </li>
                {[...Array(totalPages)].map((_, index) => {
                  const page = index + 1;
                  if (
                    page === 1 ||
                    page === totalPages ||
                    (page >= currentPage - 1 && page <= currentPage + 1)
                  ) {
                    return (
                      <li key={page} className={`page-item ${currentPage === page ? 'active' : ''}`}>
                        <button
                          className="page-link"
                          onClick={() => handlePageChange(page)}
                        >
                          {page}
                        </button>
                      </li>
                    );
                  } else if (page === currentPage - 2 || page === currentPage + 2) {
                    return (
                      <li key={page} className="page-item disabled">
                        <span className="page-link">...</span>
                      </li>
                    );
                  }
                  return null;
                })}
                <li className={`page-item ${currentPage === totalPages ? 'disabled' : ''}`}>
                  <button
                    className="page-link"
                    onClick={() => handlePageChange(currentPage + 1)}
                    disabled={currentPage === totalPages}
                  >
                    Siguiente
                  </button>
                </li>
              </ul>
            </nav>
          </div>
        )}
      </div>
    </div>
  );
};

export default Planta;
