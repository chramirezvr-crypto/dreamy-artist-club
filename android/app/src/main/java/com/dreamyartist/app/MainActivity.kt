package com.dreamyartist.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.viewModels
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import com.dreamyartist.app.ui.screens.ProfileScreen

class MainActivity : ComponentActivity() {
    private val viewModel: ProfileViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Reemplaza por el ID de sesión de Supabase Auth cuando conectes login
        val targetUserId = intent.getStringExtra("user_id") ?: ""

        setContent {
            MaterialTheme {
                val state by viewModel.uiState.collectAsState()

                LaunchedEffect(targetUserId) {
                    if (targetUserId.isNotBlank()) {
                        viewModel.loadProfile(targetUserId)
                    }
                }

                Scaffold(modifier = Modifier.fillMaxSize()) { innerPadding ->
                    when {
                        targetUserId.isBlank() -> {
                            Box(
                                modifier = Modifier
                                    .fillMaxSize()
                                    .padding(innerPadding),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text("Conecta sesión de Supabase Auth para cargar el perfil")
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
