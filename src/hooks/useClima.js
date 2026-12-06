import { useCallback, useEffect, useRef, useState } from "react";
import { API_KEY, traerClima } from "../lib/clima";

// estado: "pedir" | "cargando" | "bloqueada" | "listo" | "error"
// La primera vez muestra la pantalla de permiso. Una vez que el usuario permitió la
// ubicación, al recargar (F5) carga el clima directo, sin volver a mostrar esa pantalla.
const CLAVE_PERMISO = "climapp-ubicacion-permitida";

const leerMarca = () => {
  try {
    return localStorage.getItem(CLAVE_PERMISO) === "1";
  } catch {
    return false;
  }
};
const guardarMarca = (valor) => {
  try {
    if (valor) localStorage.setItem(CLAVE_PERMISO, "1");
    else localStorage.removeItem(CLAVE_PERMISO);
  } catch {
    /* sin almacenamiento: no pasa nada */
  }
};

export default function useClima() {
  // Si ya permitió antes, arranca en "cargando" para no mostrar la pantalla de permiso
  const [estado, setEstado] = useState(
    !API_KEY ? "error" : leerMarca() ? "cargando" : "pedir",
  );
  const [error, setError] = useState(API_KEY ? null : "clave");
  const [esperandoPermiso, setEsperandoPermiso] = useState(false);
  const [datos, setDatos] = useState(null);
  const [actualizado, setActualizado] = useState(null);
  const [actualizando, setActualizando] = useState(false);
  const coords = useRef(null);
  // null = mi ubicación; si no, la ciudad elegida en el buscador
  const [ciudad, setCiudad] = useState(null);

  const cargar = useCallback(async (lat, lon, silencioso = false) => {
    coords.current = { lat, lon };
    if (silencioso) setActualizando(true);
    else setEstado("cargando");
    try {
      const nuevos = await traerClima(lat, lon);
      setDatos(nuevos);
      setActualizado(new Date());
      setError(null);
      setEstado("listo");
    } catch (e) {
      setError(e.message);
      if (!silencioso) setEstado("error");
    } finally {
      setActualizando(false);
    }
  }, []);

  // Abre el aviso del navegador para pedir la ubicación (o la usa directo si ya está permitida)
  const pedirUbicacion = useCallback(() => {
    if (!API_KEY) return;
    if (!("geolocation" in navigator)) {
      setEstado("bloqueada");
      return;
    }
    setEsperandoPermiso(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setEsperandoPermiso(false);
        guardarMarca(true);
        setCiudad(null);
        cargar(pos.coords.latitude, pos.coords.longitude);
      },
      (err) => {
        setEsperandoPermiso(false);
        if (err.code === err.PERMISSION_DENIED) {
          guardarMarca(false);
          setEstado("bloqueada");
        } else {
          setError("ubicacion");
          setEstado("error");
        }
      },
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 },
    );
  }, [cargar]);

  // Al abrir o recargar: si el permiso ya está dado, carga el clima solo
  useEffect(() => {
    if (!API_KEY || !("geolocation" in navigator)) return;
    let activo = true;

    const arrancar = async () => {
      let permitido;
      try {
        if (navigator.permissions?.query) {
          const p = await navigator.permissions.query({ name: "geolocation" });
          permitido = p.state === "granted";
        }
      } catch {
        permitido = undefined;
      }
      // Navegadores que no informan el permiso: usa la marca guardada
      if (permitido === undefined) permitido = leerMarca();
      if (!activo) return;

      if (permitido) pedirUbicacion();
      else {
        guardarMarca(false);
        setEstado("pedir");
      }
    };

    arrancar();
    return () => {
      activo = false;
    };
  }, [pedirUbicacion]);

  // Ver el clima de otra ciudad
  const verCiudad = useCallback(
    (c) => {
      setCiudad(c);
      cargar(c.lat, c.lon);
    },
    [cargar],
  );

  const actualizar = useCallback(() => {
    if (coords.current) cargar(coords.current.lat, coords.current.lon, true);
  }, [cargar]);

  // Se refresca solo cada 10 minutos
  useEffect(() => {
    if (estado !== "listo") return;
    const id = setInterval(actualizar, 10 * 60 * 1000);
    return () => clearInterval(id);
  }, [estado, actualizar]);

  return {
    estado,
    error,
    datos,
    actualizado,
    actualizando,
    esperandoPermiso,
    ciudad,
    actualizar,
    pedirUbicacion,
    verCiudad,
  };
}