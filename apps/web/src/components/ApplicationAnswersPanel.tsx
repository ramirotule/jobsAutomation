"use client";

import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import {
  EMPTY_PREFS,
  MOTIVATION_OPTIONS,
  WORK_AUTHORIZATION_OPTIONS,
  WORK_MODE_OPTIONS,
  normalizePrefs,
  normalizeSavedAnswers,
  type ApplicationPrefs,
  type SavedAnswer,
} from "@/lib/applicationPrefs";

const inputCls =
  "w-full px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-gray-800 text-slate-900 dark:text-slate-100 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none transition-all text-sm placeholder:text-slate-400 dark:placeholder:text-slate-500";

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <label className="text-xs font-bold uppercase tracking-wider text-slate-400 ml-1">
        {label}
        {hint && <span className="text-[10px] text-slate-300 normal-case font-normal ml-2">({hint})</span>}
      </label>
      {children}
    </div>
  );
}

function Section({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <div className="pt-5 first:pt-0 border-t first:border-t-0 border-gray-100 dark:border-gray-800 space-y-4">
      <div>
        <p className="text-sm font-bold text-gray-900 dark:text-gray-100">{title}</p>
        <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{description}</p>
      </div>
      {children}
    </div>
  );
}

interface Props {
  onToast: (message: string, type?: "success" | "error") => void;
}

/** Answers the Chrome extension uses on application forms. */
export default function ApplicationAnswersPanel({ onToast }: Props) {
  const supabase = createClient();
  const [prefs, setPrefs] = useState<ApplicationPrefs>(EMPTY_PREFS);
  const [saved, setSaved] = useState<SavedAnswer[]>([]);
  const [userId, setUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState("");

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      setUserId(user.id);
      const { data } = await supabase.from("profiles").select("application_prefs, saved_answers").eq("id", user.id).maybeSingle();
      setPrefs(normalizePrefs(data?.application_prefs));
      setSaved(normalizeSavedAnswers(data?.saved_answers));
      setLoading(false);
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const set = <K extends keyof ApplicationPrefs>(key: K, value: ApplicationPrefs[K]) =>
    setPrefs((current) => ({ ...current, [key]: value }));

  function toggleMotivation(value: string) {
    set("motivations", prefs.motivations.includes(value) ? prefs.motivations.filter((m) => m !== value) : [...prefs.motivations, value]);
  }

  async function save(nextSaved = saved) {
    if (!userId) return;
    setSaving(true);
    const { error } = await supabase
      .from("profiles")
      .update({ application_prefs: prefs, saved_answers: nextSaved })
      .eq("id", userId);
    setSaving(false);
    if (error) {
      onToast(
        /application_prefs|saved_answers/.test(error.message)
          ? "Falta correr la migración 022 en Supabase"
          : error.message,
        "error"
      );
      return false;
    }
    onToast("Respuestas guardadas");
    return true;
  }

  function editSaved(index: number, answer: string) {
    setSaved((current) => current.map((item, i) => (i === index ? { ...item, answer } : item)));
  }

  async function removeSaved(index: number) {
    const next = saved.filter((_, i) => i !== index);
    setSaved(next);
    await save(next);
  }

  if (loading) {
    return <div className="text-sm text-gray-500 py-8 text-center">Cargando…</div>;
  }

  const visible = saved
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => !filter || `${item.question} ${item.answer}`.toLowerCase().includes(filter.toLowerCase()))
    .reverse();

  return (
    <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl p-4 sm:p-6 space-y-5 animate-in fade-in slide-in-from-bottom-2 duration-300">
      <Section
        title="Permiso de trabajo y modalidad"
        description="Con esto la extensión contesta solas las preguntas de visa, sponsor, mudanza y oficina."
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Permiso de trabajo">
            <select value={prefs.workAuthorization} onChange={(e) => set("workAuthorization", e.target.value as ApplicationPrefs["workAuthorization"])} className={inputCls}>
              <option value="">Sin definir</option>
              {WORK_AUTHORIZATION_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </Field>
          <Field label="Modalidad">
            <select value={prefs.workMode} onChange={(e) => set("workMode", e.target.value as ApplicationPrefs["workMode"])} className={inputCls}>
              <option value="">Sin definir</option>
              {WORK_MODE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </Field>
        </div>
        {prefs.workAuthorization === "other" && (
          <Field label="Detalle del permiso">
            <input value={prefs.workAuthorizationNotes} onChange={(e) => set("workAuthorizationNotes", e.target.value)} className={inputCls} placeholder="Ej: ciudadanía argentina y residencia en Uruguay" />
          </Field>
        )}
        <Field label="¿Cómo te enteraste del puesto?" hint="respuesta por defecto">
          <input value={prefs.howHeard} onChange={(e) => set("howHeard", e.target.value)} className={inputCls} placeholder="LinkedIn" />
        </Field>
      </Section>

      <Section
        title="Experiencia técnica"
        description="Para las preguntas del tipo “¿cuántos años tenés con React?” o “¿qué porcentaje de tu trabajo es front-end?”."
      >
        <Field label="Años por tecnología" hint="separados por coma">
          <input value={prefs.techYears} onChange={(e) => set("techYears", e.target.value)} className={inputCls} placeholder="React: 5, TypeScript: 4, Next.js: 3, Node.js: 2" />
        </Field>
        <Field label="% de trabajo front-end" hint="el resto se toma como back-end">
          <input type="number" min={0} max={100} value={prefs.frontendPercent} onChange={(e) => set("frontendPercent", e.target.value)} className={inputCls} placeholder="80" />
        </Field>
      </Section>

      <Section
        title="Motivación"
        description="La IA usa esto para redactar “¿por qué querés este puesto?” o “¿qué esperás de nosotros?”, adaptado a cada empresa."
      >
        <div className="flex flex-wrap gap-2">
          {MOTIVATION_OPTIONS.map((option) => {
            const active = prefs.motivations.includes(option.value);
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => toggleMotivation(option.value)}
                className={`text-sm px-3 py-1.5 rounded-lg border transition-colors ${
                  active
                    ? "bg-indigo-600 text-white border-indigo-600"
                    : "bg-white dark:bg-gray-900 text-gray-600 dark:text-gray-400 border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800"
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
        <Field label="Por qué te sumarías a una empresa" hint="con tus palabras">
          <textarea rows={3} value={prefs.motivationNotes} onChange={(e) => set("motivationNotes", e.target.value)} className={inputCls} placeholder="Ej: busco un lugar donde quedarme varios años, construyendo producto que use gente real…" />
        </Field>
        <Field label="Qué esperás de la empresa y del puesto">
          <textarea rows={3} value={prefs.expectationNotes} onChange={(e) => set("expectationNotes", e.target.value)} className={inputCls} placeholder="Ej: un equipo que haga code review en serio, objetivos claros y posibilidad de crecer a un rol más senior…" />
        </Field>
      </Section>

      <Section
        title="Datos demográficos (opcional)"
        description="Algunos formularios, sobre todo de EE.UU., los piden de forma voluntaria. Lo que dejes vacío no se contesta."
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Género">
            <input value={prefs.gender} onChange={(e) => set("gender", e.target.value)} className={inputCls} placeholder="Ej: Male / Prefiero no decir" />
          </Field>
          <Field label="Pronombres">
            <input value={prefs.pronouns} onChange={(e) => set("pronouns", e.target.value)} className={inputCls} placeholder="Ej: he/him" />
          </Field>
          <Field label="Etnia">
            <input value={prefs.ethnicity} onChange={(e) => set("ethnicity", e.target.value)} className={inputCls} placeholder="Ej: Hispanic or Latino" />
          </Field>
          <Field label="Veterano (EE.UU.)">
            <input value={prefs.veteran} onChange={(e) => set("veteran", e.target.value)} className={inputCls} placeholder="Ej: No" />
          </Field>
          <Field label="Discapacidad">
            <input value={prefs.disability} onChange={(e) => set("disability", e.target.value)} className={inputCls} placeholder="Ej: No" />
          </Field>
        </div>
      </Section>

      <div className="flex justify-end">
        <button
          onClick={() => save()}
          disabled={saving}
          className="w-full sm:w-auto bg-indigo-600 text-white text-sm px-6 py-2.5 rounded-xl font-bold hover:bg-indigo-700 disabled:opacity-50 transition-all"
        >
          {saving ? "Guardando..." : "Guardar respuestas"}
        </button>
      </div>

      <Section
        title={`Respuestas guardadas (${saved.length})`}
        description="Lo que contestaste en otros formularios. Se guardan desde la extensión con “Guardar mis respuestas y registrar postulación” y se reutilizan cuando aparece una pregunta parecida."
      >
        {saved.length === 0 ? (
          <p className="text-sm text-gray-500 dark:text-gray-400">Todavía no hay respuestas guardadas.</p>
        ) : (
          <>
            {saved.length > 6 && (
              <input value={filter} onChange={(e) => setFilter(e.target.value)} className={inputCls} placeholder="Buscar una pregunta…" />
            )}
            <ul className="space-y-3">
              {visible.map(({ item, index }) => (
                <li key={`${item.question}-${index}`} className="rounded-xl border border-gray-200 dark:border-gray-800 p-3 space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-sm font-medium text-gray-800 dark:text-gray-200">{item.question}</p>
                    <button
                      onClick={() => removeSaved(index)}
                      className="shrink-0 p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950"
                      aria-label="Borrar respuesta"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                  <textarea
                    rows={item.answer.length > 80 ? 3 : 1}
                    value={item.answer}
                    onChange={(e) => editSaved(index, e.target.value)}
                    onBlur={() => save()}
                    className={inputCls}
                  />
                </li>
              ))}
            </ul>
          </>
        )}
      </Section>
    </div>
  );
}
