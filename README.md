# Dreamy Artist Club

Crea una aplicación web responsive y moderna en español para una comunidad artística llamada "Dreamy & Artist", diseñada con estética visual cuidada, amigable tanto en celular como en computadora.

​1. Privacidad y autenticación:

​Permite que los usuarios se registren e inicien sesión usando únicamente un nombre de usuario único y contraseña (sin pedir correo personal, teléfono ni datos sensibles; si el backend requiere formato de email, genera uno interno automáticamente a partir del nombre de usuario).

​Incluye roles de admin y miembro.

​2. Perfil personal y "Dreamy totems":

​Cada usuario tiene un perfil personal con su nombre de usuario, avatar/bio editable, rol y su contador visible de Dreamy totems.

​Muestra un historial o registro de movimientos de sus Dreamy totems (motivo, cantidad sumada o restada y fecha) para que el puntaje sea transparente.

​3. Actividades y retos:

​Crea un tablero de actividades/retos filtrable por tipo: diario, semanal y mensual, mostrando título, descripción, fecha límite y recompensa en Dreamy totems.

​Los miembros pueden confirmar su participación / asistencia en una actividad y ver su estado en cada reto.

​4. Panel de administración (admin):

​Solo los usuarios con rol admin pueden crear, editar o eliminar actividades/retos, cambiar el estado de asistencia/participación de los miembros y asignar o descontar Dreamy totems a los usuarios (actualizando su saldo y dejando registro en el historial).

​5. Arquitectura:

​Estructura el código de forma limpia y modular (frontend moderno con Tailwind CSS y backend/base de datos lista para conectar o simular inicialmente con datos de prueba claros) e incluye un esquema de tablas para users, activities, participations y totem_logs.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/a2d046a8-12fd-57d5-a936-d5073998f20d).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
