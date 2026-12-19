package com.dreamyartist.app

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.dreamyartist.app.core.DreamySupabase
import com.dreamyartist.app.core.MoorePostDto
import com.dreamyartist.app.core.ProfileDto
import io.github.jan.tennert.supabase.postgrest.from
import io.github.jan.tennert.supabase.postgrest.query.Columns
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable

data class ProfileUiState(
    val isLoading: Boolean = true,
    val profile: ProfileDto? = null,
    val posts: List<MoorePostDto> = emptyList(),
    val friendsCount: Int = 0,
    val likesReceived: Int = 0,
    val errorMessage: String? = null,
)

@Serializable
private data class IdRow(val id: String? = null)

@Serializable
private data class FriendshipRow(
    val id: String? = null,
    val status: String? = null,
)

class ProfileViewModel : ViewModel() {
    private val _uiState = MutableStateFlow(ProfileUiState())
    val uiState: StateFlow<ProfileUiState> = _uiState.asStateFlow()

    fun loadProfile(userId: String) {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isLoading = true, errorMessage = null)

            runCatching {
                val db = DreamySupabase.client

                val profile = db.from("profiles")
                    .select {
                        filter { eq("id", userId) }
                    }
                    .decodeSingle<ProfileDto>()

                val posts = db.from("moore_posts")
                    .select {
                        filter { eq("user_id", userId) }
                    }
                    .decodeList<MoorePostDto>()

                // Amigos aceptados donde el usuario participa como emisor o receptor
                val sentFriends = db.from("friendships")
                    .select(Columns.list("id", "status")) {
                        filter {
                            eq("requester_id", userId)
                            eq("status", "accepted")
                        }
                    }
                    .decodeList<FriendshipRow>()

                val receivedFriends = db.from("friendships")
                    .select(Columns.list("id", "status")) {
                        filter {
                            eq("addressee_id", userId)
                            eq("status", "accepted")
                        }
                    }
                    .decodeList<FriendshipRow>()

                // Conteo de likes recibidos en las publicaciones del usuario
                val postIds = posts.map { it.id }
                val likesCount = if (postIds.isEmpty()) {
                    0
                } else {
                    db.from("moore_likes")
                        .select(Columns.list("id")) {
                            filter { isIn("post_id", postIds) }
                        }
                        .decodeList<IdRow>()
                        .size
                }

                ProfileUiState(
                    isLoading = false,
                    profile = profile,
                    posts = posts,
                    friendsCount = sentFriends.size + receivedFriends.size,
                    likesReceived = likesCount,
                )
            }.onFailure { err ->
                _uiState.value = _uiState.value.copy(
                    isLoading = false,
                    errorMessage = err.message ?: "No se pudo cargar el perfil",
                )
            }
        }
    }
}
