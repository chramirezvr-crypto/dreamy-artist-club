package com.dreamyartist.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.viewModels
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import com.dreamyartist.app.core.DreamySupabase
import com.dreamyartist.app.ui.screens.LoginScreen
import com.dreamyartist.app.ui.screens.ProfileScreen
import com.dreamyartist.app.ui.theme.DreamyArtistTheme
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.auth.status.SessionStatus

class MainActivity : ComponentActivity() {

    private val viewModel: MainViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val fallbackUserId = intent.getStringExtra("user_id") ?: ""

        setContent {
            DreamyArtistTheme {
                val state by viewModel.uiState.collectAsState()
                val sessionStatus by DreamySupabase.client.auth.sessionStatus.collectAsState()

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

                Scaffold(
                    modifier = Modifier.fillMaxSize(),
                ) { innerPadding ->
                    when {
                        sessionStatus is SessionStatus.Initializing -> {
                            LoadingScreen(
                                modifier = Modifier.padding(innerPadding),
                            )
                        }

                        activeUserId.isBlank() -> {
                            LoginScreen(
                                modifier = Modifier.padding(innerPadding),
                            )
                        }

                        state.isLoading -> {
                            LoadingScreen(
                                modifier = Modifier.padding(innerPadding),
                            )
                        }

                        state.errorMessage != null -> {
                            Box(
                                modifier = Modifier
                                    .fillMaxSize()
                                    .padding(innerPadding),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(state.errorMessage ?: "No se pudo cargar tu perfil.")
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

@Composable
private fun LoadingScreen(
    modifier: Modifier = Modifier,
) {
    Box(
        modifier = modifier.fillMaxSize(),
        contentAlignment = Alignment.Center,
    ) {
        CircularProgressIndicator()
    }
}
