package com.dreamyartist.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.viewModels
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import com.dreamyartist.app.core.DreamySupabase
import com.dreamyartist.app.ui.screens.ProfileScreen
import io.github.jan.supabase.auth.SessionStatus
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.auth.providers.builtin.Email
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    private val viewModel: ProfileViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val fallbackUserId = intent.getStringExtra("user_id") ?: ""

        setContent {
            MaterialTheme {
                val state by viewModel.uiState.collectAsState()
                val sessionStatus by DreamySupabase.client.auth.sessionStatus.collectAsState()
                val scope = rememberCoroutineScope()

                val sessionUserId = when (val status = sessionStatus) {
                    is SessionStatus.Authenticated -> status.session.user?.id.orEmpty()
                    else -> DreamySupabase.client.auth.currentSessionOrNull()?.user?.id.orEmpty()
                }
                val activeUserId = sessionUserId.ifBlank { fallbackUserId }

                LaunchedEffect(activeUserId) {
                    if (activeUserId.isNotBlank()) {
                        viewModel.loadProfile(activeUserId)
                    }
                }

                Scaffold(modifier = Modifier.fillMaxSize()) { innerPadding ->
                    when {
                        sessionStatus is SessionStatus.Initializing -> {
                            Box(
                                modifier = Modifier
                                    .fillMaxSize()
                                    .padding(innerPadding),
                                contentAlignment = Alignment.Center,
                            ) {
                                CircularProgressIndicator()
                            }
                        }

                        activeUserId.isBlank() -> {
                            var email by remember { mutableStateOf("") }
                            var password by remember { mutableStateOf("") }
                            var isSigningIn by remember { mutableStateOf(false) }
                            var authError by remember { mutableStateOf<String?>(null) }

                            Column(
                                modifier = Modifier
                                    .fillMaxSize()
                                    .padding(innerPadding)
                                    .padding(24.dp),
                                verticalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterVertically),
                                horizontalAlignment = Alignment.CenterHorizontally,
                            ) {
                                Text(
                                    text = "Conecta sesión de Supabase Auth para cargar el perfil",
                                    style = MaterialTheme.typography.bodyLarge,
                                )
                                OutlinedTextField(
                                    value = email,
                                    onValueChange = { email = it },
                                    label = { Text("Correo") },
                                    singleLine = true,
                                    modifier = Modifier.fillMaxWidth(),
                                )
                                OutlinedTextField(
                                    value = password,
                                    onValueChange = { password = it },
                                    label = { Text("Contraseña") },
                                    singleLine = true,
                                    visualTransformation = PasswordVisualTransformation(),
                                    modifier = Modifier.fillMaxWidth(),
                                )
                                if (authError != null) {
                                    Text(
                                        text = authError ?: "",
                                        color = MaterialTheme.colorScheme.error,
                                    )
                                }
                                Button(
                                    enabled = !isSigningIn && email.isNotBlank() && password.isNotBlank(),
                                    modifier = Modifier.fillMaxWidth(),
                                    onClick = {
                                        scope.launch {
                                            isSigningIn = true
                                            authError = null
                                            runCatching {
                                                DreamySupabase.client.auth.signInWith(Email) {
                                                    this.email = email.trim()
                                                    this.password = password
                                                }
                                            }.onFailure { err ->
                                                authError = err.message ?: "No se pudo iniciar sesión"
                                            }
                                            isSigningIn = false
                                        }
                                    },
                                ) {
                                    Text(if (isSigningIn) "Entrando..." else "Iniciar sesión")
                                }
                            }
                        }

                        state.isLoading -> {
                            Box(
                                modifier = Modifier
                                    .fillMaxSize()
                                    .padding(innerPadding),
                                contentAlignment = Alignment.Center,
                            ) {
                                CircularProgressIndicator()
                            }
                        }

                        state.errorMessage != null -> {
                            Box(
                                modifier = Modifier
                                    .fillMaxSize()
                                    .padding(innerPadding),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(state.errorMessage ?: "Error")
                            }
                        }

                        state.profile != null -> {
                            ProfileScreen(
                                profile = state.profile!!,
                                friendsCount = state.friendsCount,
                                likesReceived = state.likesReceived,
                                posts = state.posts,
                                modifier = Modifier.padding(innerPadding),
                            )
                        }
                    }
                }
            }
        }
    }
}
